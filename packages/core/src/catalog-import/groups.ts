import type { AppConfig } from "@dopusk/config";
import type { ConnectorSchema, ConnectorSchemaMap } from "@dopusk/connector-kit";
import {
  type ExternalRef,
  gitlabImportAccessLevelSchema,
  type ImportGroupPreviewItem,
  type ImportGroupsApplyBody,
  type ImportGroupsApplyResponse,
  type ImportGroupsPreviewResponse,
} from "@dopusk/contract";
import type { DB, DopuskDatabase, Json } from "@dopusk/db";
import { sql, type Transaction } from "kysely";
import type { Actor } from "../actor";
import {
  AUDIT_ACTION,
  AUDIT_OBJECT_TYPE,
  type AuditedTransactionOptions,
  type AuditReceipt,
  auditedTransaction,
} from "../audit";
import { requireAdmin, type UserActor } from "../auth";
import {
  forbiddenSnapshotRoleIssues,
  loadForbiddenSnapshotRoles,
  validateExternalRef,
} from "../catalog";
import type { Clock } from "../clock";
import { AppError } from "../errors";
import { hasIndirectGroupMembers } from "../reconcile/group-membership";
import { getSystemSnapshotMeta } from "../snapshot";
import { forbiddenGroupNames, isForbiddenGroup } from "./group-policy";

type ImportDb = DopuskDatabase | Transaction<DB>;
type Connection = AppConfig["systems"][number]["connection"];

export interface CatalogImportOptions {
  config: AppConfig;
  schemas: ConnectorSchemaMap;
  clock?: Clock;
  correlationId?: string;
  secretValues?: readonly string[];
}

interface SystemRow {
  id: string;
  code: string;
  connector_type: string;
}

interface ClientRoleRef {
  client: string;
  role: string;
}

interface GroupRoles {
  realmRoles: string[];
  clientRoles: ClientRoleRef[];
}

interface SnapshotGroup {
  name: string;
  roles: GroupRoles;
  attrs: Json;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const items: unknown[] = value;
  return items.filter((item): item is string => typeof item === "string");
}

export function linkedMemberImportScope(schema?: ConnectorSchema): ReadonlySet<string> | undefined {
  const scope = schema?.externalRef.meta()?.linkedMemberImportScope;
  return Array.isArray(scope) ? new Set(asStringArray(scope)) : undefined;
}

function auditOptions(admin: UserActor, options: CatalogImportOptions): AuditedTransactionOptions {
  return {
    actor: admin,
    clock: options.clock,
    correlationId: options.correlationId,
    secretValues: options.secretValues,
  };
}

async function loadSystem(db: ImportDb, code: string, lock = false): Promise<SystemRow> {
  let query = db
    .selectFrom("target_system")
    .select(["id", "code", "connector_type"])
    .where("code", "=", code);
  if (lock) {
    query = query.forUpdate();
  }
  const system = await query.executeTakeFirst();
  if (!system) {
    throw new AppError("not_found", `System "${code}" not found`);
  }
  return system;
}

function groupImportSchema(system: SystemRow, schemas: ConnectorSchemaMap): ConnectorSchema {
  const schema = Object.hasOwn(schemas, system.code) ? schemas[system.code] : undefined;
  if (!schema?.supportsGroupImport || schema.type !== system.connector_type) {
    throw new AppError("validation", `System "${system.code}" does not support group import`, {
      issues: [{ path: "system", message: "The connector does not support group import" }],
    });
  }
  return schema;
}

function groupImportFilter(
  schema: ConnectorSchema,
  connection: Connection | undefined,
): (object: string) => boolean {
  if (schema.inScope) {
    if (!schema.inScope(connection)) {
      throw new AppError("validation", "Group import requires an explicit object scope", {
        issues: [{ path: "system", message: "Configure the connector's object scope" }],
      });
    }
    return (object) => schema.inScope?.(connection, object) === true;
  }
  const allowedObjects = linkedMemberImportScope(schema);
  return (object) => allowedObjects?.has(object) ?? true;
}

async function suggestedLevels(
  db: ImportDb,
  systemId: string,
  connection: Connection | undefined,
  schema: ConnectorSchema,
): Promise<Map<string, string>> {
  const rows = await db
    .selectFrom("external_object as member")
    .leftJoin("external_object as account", (join) =>
      join
        .onRef("account.system_id", "=", "member.system_id")
        .onRef("account.external_id", "=", "member.external_id")
        .on("account.kind", "=", "account")
        .on("account.parent_external_id", "=", ""),
    )
    .select([
      "member.parent_external_id",
      "member.name",
      "member.attrs",
      "account.attrs as account_attrs",
    ])
    .where("member.system_id", "=", systemId)
    .where("member.kind", "=", "membership")
    .where(sql<boolean>`member.attrs ->> 'state' is distinct from 'pending'`)
    .execute();
  const counts = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (
      schema.importLoginAllowed?.(connection, row.name) === false ||
      (isPlainRecord(row.account_attrs) && row.account_attrs.bot === true)
    ) {
      continue;
    }
    const level = isPlainRecord(row.attrs) ? row.attrs.level : undefined;
    if (typeof level !== "string") continue;
    const groupCounts = counts.get(row.parent_external_id) ?? new Map<string, number>();
    groupCounts.set(level, (groupCounts.get(level) ?? 0) + 1);
    counts.set(row.parent_external_id, groupCounts);
  }
  const result = new Map<string, string>();
  for (const [path, groupCounts] of counts) {
    let best = 0;
    for (const level of schema.levels?.(path) ?? []) {
      const count = groupCounts.get(level) ?? 0;
      if (count > best) {
        result.set(path, level);
        best = count;
      }
    }
  }
  return result;
}

function groupLevelFields(
  schema: ConnectorSchema,
  path: string,
  suggestedLevel: string | null,
): Pick<ImportGroupPreviewItem, "levels" | "suggestedLevel" | "suggestedAccessLevel"> {
  const levels = schema.levels?.(path);
  if (!levels?.length) return {};
  const legacy = levels.every((level) => gitlabImportAccessLevelSchema.safeParse(level).success);
  return {
    levels: [...levels],
    suggestedLevel,
    ...(legacy
      ? {
          suggestedAccessLevel:
            gitlabImportAccessLevelSchema.safeParse(suggestedLevel).data ?? null,
        }
      : {}),
  };
}

function leveledExternalRef(
  options: CatalogImportOptions,
  systemCode: string,
  path: string,
  level: string | undefined,
  maxLevel: string | undefined,
): Json | undefined {
  if (level === undefined) return undefined;
  return validateExternalRef(options.schemas, systemCode, {
    object: path,
    level,
    ...(maxLevel === undefined ? {} : { maxLevel }),
  });
}

function readRoles(attrs: Json): GroupRoles {
  const record = isPlainRecord(attrs) ? attrs : {};
  const clientRoles: ClientRoleRef[] = [];
  const rawClientRoles: unknown = record.clientRoles;
  if (Array.isArray(rawClientRoles)) {
    const entries: unknown[] = rawClientRoles;
    for (const entry of entries) {
      if (
        isPlainRecord(entry) &&
        typeof entry.client === "string" &&
        typeof entry.role === "string"
      ) {
        clientRoles.push({ client: entry.client, role: entry.role });
      }
    }
  }
  return { realmRoles: asStringArray(record.realmRoles), clientRoles };
}

function displayRoles(roles: GroupRoles): string[] {
  return [...roles.realmRoles, ...roles.clientRoles.map((ref) => `${ref.client}:${ref.role}`)];
}

function toExternalRef(path: string, roles: GroupRoles): ExternalRef {
  const clientRoles: Record<string, string[]> = {};
  for (const ref of roles.clientRoles) {
    const list = clientRoles[ref.client] ?? [];
    list.push(ref.role);
    clientRoles[ref.client] = list;
  }
  return {
    object: path,
    ...(roles.realmRoles.length > 0 ? { realmRoles: roles.realmRoles } : {}),
    ...(roles.clientRoles.length > 0 ? { clientRoles } : {}),
  };
}

// Undefined when the connector schema or the snapshot marks a role forbidden; for a snapshot
// group that is only a forbidden role, which is never dropped silently: ensureEntitlement
// removes every role missing from external_ref.
function importableExternalRef(
  options: CatalogImportOptions,
  systemCode: string,
  path: string,
  roles: GroupRoles,
  forbiddenInSnapshot: ReadonlySet<string>,
): Json | undefined {
  try {
    const validated = validateExternalRef(options.schemas, systemCode, toExternalRef(path, roles));
    return forbiddenSnapshotRoleIssues(validated, forbiddenInSnapshot).length > 0
      ? undefined
      : validated;
  } catch (error) {
    if (error instanceof AppError && error.code === "validation") {
      return undefined;
    }
    throw error;
  }
}

function excludedGroups(systemCode: string, config: AppConfig): ReadonlySet<string> {
  const connection = config.systems.find((entry) => entry.code === systemCode)?.connection;
  const raw: unknown = connection?.import;
  if (!isPlainRecord(raw) || !Array.isArray(raw.excludeGroups)) {
    return new Set();
  }
  return new Set(
    asStringArray(raw.excludeGroups)
      .map((path) => path.trim())
      .filter((path) => path.length > 0),
  );
}

async function loadSnapshotGroups(
  db: ImportDb,
  systemId: string,
): Promise<Map<string, SnapshotGroup>> {
  const rows = await db
    .selectFrom("external_object")
    .select(["external_id", "name", "attrs"])
    .where("system_id", "=", systemId)
    .where("kind", "=", "group")
    .orderBy("external_id", "asc")
    .execute();
  const groups = new Map<string, SnapshotGroup>();
  for (const row of rows) {
    groups.set(row.external_id, {
      name: row.name ?? row.external_id,
      roles: readRoles(row.attrs),
      attrs: row.attrs,
    });
  }
  return groups;
}

async function loadMemberCounts(db: ImportDb, systemId: string): Promise<Map<string, number>> {
  const rows = await db
    .selectFrom("external_object")
    .select((eb) => ["parent_external_id", eb.fn.countAll<string>().as("cnt")])
    .where("system_id", "=", systemId)
    .where("kind", "=", "membership")
    .where(sql<boolean>`attrs ->> 'state' is distinct from 'pending'`)
    .groupBy("parent_external_id")
    .execute();
  return new Map(rows.map((row) => [row.parent_external_id, Number(row.cnt)]));
}

async function loadExistingObjects(db: ImportDb, systemId: string): Promise<Set<string>> {
  const rows = await db
    .selectFrom("entitlement")
    .select(sql<string>`external_ref ->> 'object'`.as("object"))
    .where("system_id", "=", systemId)
    .execute();
  return new Set(rows.map((row) => row.object));
}

async function loadTakenCodes(db: ImportDb, systemId: string): Promise<Set<string>> {
  const rows = await db
    .selectFrom("entitlement")
    .select("code")
    .where("system_id", "=", systemId)
    .execute();
  return new Set(rows.map((row) => row.code));
}

function groupCode(path: string): string {
  const slug = path
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "group";
}

function uniqueCode(taken: ReadonlySet<string>, base: string): string {
  let code = base;
  for (let suffix = 2; taken.has(code); suffix += 1) {
    code = `${base}-${suffix}`;
  }
  return code;
}

export async function previewGroupImport(
  db: DopuskDatabase,
  actor: Actor | null,
  systemCode: string,
  options: CatalogImportOptions,
): Promise<ImportGroupsPreviewResponse> {
  requireAdmin(actor);
  const system = await loadSystem(db, systemCode);
  const schema = groupImportSchema(system, options.schemas);
  const connection = options.config.systems.find((entry) => entry.code === system.code)?.connection;
  const isAllowed = groupImportFilter(schema, connection);
  const requiresLevel = schema.groupImportRequiresAccessLevel;

  const meta = await getSystemSnapshotMeta(db, system.id);
  if (meta.snapshotMissing || meta.snapshotAt === null) {
    return { system: system.code, snapshotAt: null, snapshotMissing: true, groups: [] };
  }

  const [groups, memberCounts, existing, forbiddenInSnapshot, levels] = await Promise.all([
    loadSnapshotGroups(db, system.id),
    loadMemberCounts(db, system.id),
    loadExistingObjects(db, system.id),
    loadForbiddenSnapshotRoles(db, system.id),
    requiresLevel
      ? suggestedLevels(db, system.id, connection, schema)
      : Promise.resolve(new Map<string, string>()),
  ]);
  const excluded = excludedGroups(system.code, options.config);
  const forbidden = forbiddenGroupNames(connection);

  const items: ImportGroupPreviewItem[] = [];
  for (const [path, group] of groups) {
    if (!isAllowed(path)) continue;
    const state =
      excluded.has(path) ||
      schema.groupImportExcluded?.(path) ||
      isForbiddenGroup(forbidden, path, group.attrs)
        ? "excluded"
        : existing.has(path)
          ? "exists"
          : "new";
    const warnings: NonNullable<ImportGroupPreviewItem["warnings"]> = [];
    if (hasIndirectGroupMembers(group.attrs)) warnings.push("nested_groups");
    if (isPlainRecord(group.attrs) && group.attrs.hasExternalMembers === true) {
      warnings.push("external_members");
    }
    const skipReason: ImportGroupPreviewItem["skipReason"] =
      state === "new" &&
      !requiresLevel &&
      importableExternalRef(options, system.code, path, group.roles, forbiddenInSnapshot) ===
        undefined
        ? "forbidden_role"
        : undefined;
    items.push({
      path,
      name: group.name,
      state,
      ...(skipReason !== undefined ? { skipReason } : {}),
      roles: displayRoles(group.roles),
      members: memberCounts.get(path) ?? 0,
      ...(warnings.length > 0 ? { warnings } : {}),
      ...(requiresLevel ? groupLevelFields(schema, path, levels.get(path) ?? null) : {}),
    });
  }

  return {
    system: system.code,
    snapshotAt: meta.snapshotAt.toISOString(),
    snapshotMissing: false,
    groups: items,
  };
}

export async function applyGroupImport(
  db: DopuskDatabase,
  actor: Actor | null,
  input: ImportGroupsApplyBody,
  options: CatalogImportOptions,
): Promise<ImportGroupsApplyResponse> {
  const admin = requireAdmin(actor);
  return auditedTransaction(db, auditOptions(admin, options), async ({ trx, audit: record }) => {
    const system = await loadSystem(trx, input.system, true);
    const schema = groupImportSchema(system, options.schemas);
    const connection = options.config.systems.find(
      (entry) => entry.code === system.code,
    )?.connection;
    const isAllowed = groupImportFilter(schema, connection);
    const requiresLevel = schema.groupImportRequiresAccessLevel;

    const groups = await loadSnapshotGroups(trx, system.id);
    const [existing, takenCodes, forbiddenInSnapshot, levels] = await Promise.all([
      loadExistingObjects(trx, system.id),
      loadTakenCodes(trx, system.id),
      loadForbiddenSnapshotRoles(trx, system.id),
      requiresLevel
        ? suggestedLevels(trx, system.id, connection, schema)
        : Promise.resolve(new Map<string, string>()),
    ]);
    const excluded = excludedGroups(system.code, options.config);
    const forbidden = forbiddenGroupNames(connection);

    const report: ImportGroupsApplyResponse = { created: 0, skipped: 0, disappeared: [] };
    const receipts: AuditReceipt[] = [];

    for (const path of input.paths) {
      const group = groups.get(path);
      if (!group || !isAllowed(path)) {
        report.disappeared.push(path);
        continue;
      }
      const externalRef =
        excluded.has(path) ||
        schema.groupImportExcluded?.(path) ||
        isForbiddenGroup(forbidden, path, group.attrs)
          ? undefined
          : requiresLevel
            ? leveledExternalRef(
                options,
                system.code,
                path,
                input.accessLevels?.[path] ?? levels.get(path),
                input.maxAccessLevels?.[path],
              )
            : importableExternalRef(options, system.code, path, group.roles, forbiddenInSnapshot);
      if (existing.has(path) || externalRef === undefined) {
        report.skipped += 1;
        continue;
      }

      const code = uniqueCode(takenCodes, groupCode(path));
      const inserted = await trx
        .insertInto("entitlement")
        .values({
          system_id: system.id,
          code,
          name: group.name,
          description: null,
          external_ref: externalRef,
          approval_class: "standard",
          term_policy: "class",
          default_term_days: null,
          max_term_days: null,
          approvals_required: null,
          is_requestable: false,
          reconcile_mode: "off",
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      existing.add(path);
      takenCodes.add(code);
      report.created += 1;
      receipts.push(
        await record({
          action: AUDIT_ACTION.IMPORT_APPLIED,
          objectType: AUDIT_OBJECT_TYPE.ENTITLEMENT,
          objectId: Number(inserted.id),
          details: {
            system: system.code,
            path,
            name: inserted.name,
            code: inserted.code,
            roles: displayRoles(group.roles),
          },
        }),
      );
    }

    const summary = await record({
      action: AUDIT_ACTION.IMPORT_APPLIED,
      objectType: AUDIT_OBJECT_TYPE.TARGET_SYSTEM,
      objectId: Number(system.id),
      details: {
        created: report.created,
        skipped: report.skipped,
        disappeared: report.disappeared,
      },
    });
    const audits: [AuditReceipt, ...AuditReceipt[]] = [summary, ...receipts];
    return { result: report, audits };
  });
}
