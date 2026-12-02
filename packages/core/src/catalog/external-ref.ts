import type { ConnectorSchemaMap } from "@dopusk/connector-kit";
import type { ExternalRef } from "@dopusk/contract";
import type { DB, DopuskDatabase, Json } from "@dopusk/db";
import { sql, type Transaction } from "kysely";
import { AppError, type ValidationIssue } from "../errors";

// The API speaks the contract form of client roles (client -> roles); connectors and
// the stored external_ref use their canonical form ({ client, role } refs).
interface ClientRoleRef {
  client: string;
  role: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toConnectorClientRoles(clientRoles: ExternalRef["clientRoles"]): ClientRoleRef[] {
  const refs: ClientRoleRef[] = [];
  for (const [client, roles] of Object.entries(clientRoles ?? {})) {
    if (!Array.isArray(roles)) continue;
    for (const role of roles) {
      if (typeof role === "string") {
        refs.push({ client, role });
      }
    }
  }
  return refs;
}

function toConnectorExternalRef(ref: ExternalRef): Record<string, unknown> {
  const { clientRoles, ...rest } = ref;
  return {
    ...rest,
    ...(clientRoles !== undefined ? { clientRoles: toConnectorClientRoles(clientRoles) } : {}),
  };
}

export function toContractExternalRef(stored: unknown): ExternalRef | null {
  if (!isPlainObject(stored) || typeof stored.object !== "string") {
    return null;
  }
  const { clientRoles, ...rest } = stored;
  if (clientRoles === undefined) {
    return { ...rest, object: stored.object };
  }
  const record: Record<string, string[]> = {};
  if (Array.isArray(clientRoles)) {
    for (const entry of clientRoles) {
      if (
        isPlainObject(entry) &&
        typeof entry.client === "string" &&
        typeof entry.role === "string"
      ) {
        const roles = record[entry.client] ?? [];
        roles.push(entry.role);
        record[entry.client] = roles;
      }
    }
  } else if (isPlainObject(clientRoles)) {
    for (const [client, roles] of Object.entries(clientRoles)) {
      record[client] = Array.isArray(roles) ? roles.filter((role) => typeof role === "string") : [];
    }
  }
  return { ...rest, object: stored.object, clientRoles: record };
}

export function externalObject(stored: unknown): string | null {
  return isPlainObject(stored) && typeof stored.object === "string" ? stored.object : null;
}

function roleKeys(stored: unknown): Set<string> {
  const keys = new Set<string>();
  if (!isPlainObject(stored)) {
    return keys;
  }
  for (const role of Array.isArray(stored.realmRoles) ? stored.realmRoles : []) {
    if (typeof role === "string") {
      keys.add(`realm:${role}`);
    }
  }
  const clientRoles = stored.clientRoles;
  if (Array.isArray(clientRoles)) {
    for (const entry of clientRoles) {
      if (
        isPlainObject(entry) &&
        typeof entry.client === "string" &&
        typeof entry.role === "string"
      ) {
        keys.add(`client:${entry.client}:${entry.role}`);
      }
    }
  } else if (isPlainObject(clientRoles)) {
    for (const [client, roles] of Object.entries(clientRoles)) {
      for (const role of Array.isArray(roles) ? roles : []) {
        if (typeof role === "string") {
          keys.add(`client:${client}:${role}`);
        }
      }
    }
  }
  return keys;
}

export function removedRoles(before: unknown, after: unknown): boolean {
  const next = roleKeys(after);
  for (const key of roleKeys(before)) {
    if (!next.has(key)) {
      return true;
    }
  }
  return false;
}

export function jsonEquals(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => jsonEquals(item, b[index]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    return (
      aKeys.length === bKeys.length &&
      aKeys.every((key) => Object.hasOwn(b, key) && jsonEquals(a[key], b[key]))
    );
  }
  return false;
}

function toIssuePath(path: readonly PropertyKey[], clients: readonly string[]): string {
  return path
    .map((segment, index) => {
      const text = String(segment);
      if (path[0] === "clientRoles" && index === 1) {
        return clients[Number(segment)] ?? text;
      }
      return text;
    })
    .join(".");
}

export function validateExternalRef(
  schemas: ConnectorSchemaMap,
  systemCode: string,
  ref: ExternalRef,
): Json {
  const schema = Object.hasOwn(schemas, systemCode) ? schemas[systemCode] : undefined;
  if (!schema) {
    throw new AppError("validation", `System "${systemCode}" has no connector schema`, {
      issues: [{ path: "system", message: "Connector type has no external_ref schema" }],
    });
  }

  const connectorRef = toConnectorExternalRef(ref);
  const clients: string[] = [];
  const refs = connectorRef.clientRoles;
  if (Array.isArray(refs)) {
    for (const entry of refs) {
      if (isPlainObject(entry) && typeof entry.client === "string") {
        clients.push(entry.client);
      }
    }
  }

  const parsed = schema.externalRef.safeParse(connectorRef);
  if (!parsed.success) {
    const issues: ValidationIssue[] = parsed.error.issues.map((issue) => ({
      path: ["externalRef", toIssuePath(issue.path, clients)].join("."),
      message: issue.message,
    }));
    throw new AppError("validation", "Invalid externalRef", { issues });
  }
  const data: unknown = parsed.data;
  return data as Json;
}

// A snapshot taken before role names were canonical keys a role by its name as Keycloak spells
// it, spaces included. The key joins client and role with ":", which either name may contain, so
// the canonical key (the connector's rule: names trimmed) is rebuilt from the names in attrs.
function canonicalSnapshotRoleKey(externalId: string, attrs: unknown): string {
  if (!isPlainObject(attrs) || typeof attrs.role !== "string") {
    return externalId;
  }
  const role = attrs.role.trim();
  if (attrs.scope === "realm") {
    return `realm:${role}`;
  }
  if (attrs.scope === "client" && typeof attrs.client === "string") {
    return `client:${attrs.client.trim()}:${role}`;
  }
  return externalId;
}

// Role names alone do not show that a role contains a forbidden one; the snapshot marks such
// composites. Keys are the connector's role external ids (`realm:<role>`,
// `client:<client>:<role>`) of canonical names; roles that share one are forbidden if any is.
export async function loadForbiddenSnapshotRoles(
  db: DopuskDatabase | Transaction<DB>,
  systemId: string,
): Promise<ReadonlySet<string>> {
  const rows = await db
    .selectFrom("external_object")
    .select(["external_id", "attrs"])
    .where("system_id", "=", systemId)
    .where("kind", "=", "role")
    .where(sql<boolean>`attrs ->> 'forbidden' = 'true'`)
    .execute();
  return new Set(rows.map((row) => canonicalSnapshotRoleKey(row.external_id, row.attrs)));
}

// Takes only the output of validateExternalRef: the connector schema canonicalizes role names
// there, so the comparison never sees a name in a form the snapshot keys do not use.
export function forbiddenSnapshotRoleIssues(
  validated: Json,
  forbidden: ReadonlySet<string>,
): ValidationIssue[] {
  const ref = toContractExternalRef(validated);
  const issues: ValidationIssue[] = [];
  if (ref === null) {
    return issues;
  }
  (ref.realmRoles ?? []).forEach((role, index) => {
    if (forbidden.has(`realm:${role}`)) {
      issues.push({
        path: `externalRef.realmRoles.${index}`,
        message: `Realm role "${role}" is forbidden`,
      });
    }
  });
  for (const [client, roles] of Object.entries(ref.clientRoles ?? {})) {
    for (const role of roles) {
      if (forbidden.has(`client:${client}:${role}`)) {
        issues.push({
          path: `externalRef.clientRoles.${client}`,
          message: `Client role "${client}:${role}" is forbidden`,
        });
      }
    }
  }
  return issues;
}

export async function assertSnapshotRolesAllowed(
  db: DopuskDatabase | Transaction<DB>,
  systemId: string,
  validated: Json,
): Promise<void> {
  const ref = toContractExternalRef(validated);
  if (ref === null || (ref.realmRoles === undefined && ref.clientRoles === undefined)) {
    return;
  }
  const issues = forbiddenSnapshotRoleIssues(
    validated,
    await loadForbiddenSnapshotRoles(db, systemId),
  );
  if (issues.length > 0) {
    throw new AppError("validation", "Invalid externalRef", { issues });
  }
}
