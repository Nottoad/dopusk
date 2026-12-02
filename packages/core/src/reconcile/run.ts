import {
  type AppConfig,
  getEffectiveSystemCeiling,
  type ReconcileMode,
  redactSecrets,
} from "@dopusk/config";
import type { DB, DopuskDatabase, Json } from "@dopusk/db";
import { sql, type Transaction } from "kysely";
import type { Actor } from "../actor";
import { AUDIT_ACTION, AUDIT_OBJECT_TYPE, audit, flushTransactionAuditLogs } from "../audit";
import type { Clock } from "../clock";
import { AppError } from "../errors";
import type { OutboxService, WorkerLogger } from "../outbox";
import { normalizeReconcileMode, resolveEffectiveReconcileMode } from "./mode";

export interface ReconcileNotifierEvent {
  event: "drift.detected";
  dedupeKey: string;
  payload: {
    systemName: string;
    detectedAt: string;
    extraCount: number;
    missingCount: number;
  };
}

export type ReconcileNotifier = (
  trx: Transaction<DB>,
  event: ReconcileNotifierEvent,
) => Promise<unknown>;

export interface ReconcileDriftDetails {
  readonly level?: { readonly actual: string; readonly expected: string };
  readonly account_missing?: true;
  readonly group_missing?: true;
}

export interface ReconcileRunOptions {
  readonly clock: Clock;
  readonly ceiling: ReconcileMode;
  readonly protectedAccounts?: readonly string[];
  readonly protectedPersonIds?: readonly string[];
  readonly outbox?: OutboxService;
  readonly notify?: ReconcileNotifier;
  readonly secretValues?: readonly string[];
}

export type ReconcileRunResult =
  | { readonly status: "skipped"; readonly reason: "ceiling_off" }
  | { readonly status: "failed"; readonly error: string }
  | {
      readonly status: "done";
      readonly runId: string;
      readonly entitlementsChecked: number;
      readonly extraFound: number;
      readonly missingFound: number;
      readonly newExtraFound: number;
      readonly newMissingFound: number;
      readonly enforced: number;
    };

type Trx = Transaction<DB>;

interface ReconcileCounts {
  entitlementsChecked: number;
  extraFound: number;
  missingFound: number;
  newExtraFound: number;
  newMissingFound: number;
}

interface ReconcileTarget {
  readonly id: string;
  readonly reconcileMode: ReconcileMode;
  readonly object: string | null;
  readonly expectedLevel?: string;
}

interface ExtraObservation {
  readonly entitlementId: string;
  readonly accountId: string;
}

interface MissingObservation {
  readonly entitlementId: string;
  readonly details: ReconcileDriftDetails;
}

function isPlainRecord(value: Json | undefined): value is { [key: string]: Json | undefined } {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseDriftDetails(raw: Json): ReconcileDriftDetails {
  if (!isPlainRecord(raw)) {
    return {};
  }
  const level = raw.level;
  return {
    ...(isPlainRecord(level) &&
    typeof level.actual === "string" &&
    typeof level.expected === "string"
      ? { level: { actual: level.actual, expected: level.expected } }
      : {}),
    ...(raw.account_missing === true ? { account_missing: true as const } : {}),
    ...(raw.group_missing === true ? { group_missing: true as const } : {}),
  };
}

export function driftDetailsKey(details: ReconcileDriftDetails): string {
  if (details.group_missing === true) {
    return "group_missing";
  }
  if (details.account_missing === true) {
    return "account_missing";
  }
  if (details.level !== undefined) {
    return `level:${details.level.actual}:${details.level.expected}`;
  }
  return "none";
}

function parseTarget(row: {
  id: string;
  reconcile_mode: string;
  external_ref: Json;
}): ReconcileTarget {
  const reconcileMode = normalizeReconcileMode(row.reconcile_mode);
  const ref = row.external_ref;
  if (!isPlainRecord(ref) || typeof ref.object !== "string" || ref.object.trim() === "") {
    return { id: row.id, reconcileMode, object: null };
  }
  return {
    id: row.id,
    reconcileMode,
    object: ref.object,
    ...(typeof ref.accessLevel === "string" ? { expectedLevel: ref.accessLevel } : {}),
  };
}

function stringAttribute(attrs: Json, name: string): string | undefined {
  return isPlainRecord(attrs) && typeof attrs[name] === "string" ? attrs[name] : undefined;
}

// `undefined` means the grant matches the snapshot.
function missingDetails(
  groupMissing: boolean,
  accountInSnapshot: boolean,
  membershipAttrs: Json | undefined,
  expectedLevel: string | undefined,
): ReconcileDriftDetails | undefined {
  if (groupMissing) {
    return { group_missing: true };
  }
  if (!accountInSnapshot) {
    return { account_missing: true };
  }
  if (membershipAttrs === undefined) {
    return {};
  }
  const actual = stringAttribute(membershipAttrs, "accessLevel");
  if (expectedLevel === undefined || actual === undefined || actual === expectedLevel) {
    return undefined;
  }
  return { level: { actual, expected: expectedLevel } };
}

export function normalizeProtectedAccounts(values: readonly string[]): ReadonlySet<string> {
  return new Set(
    values.map((value) => value.trim().toLowerCase()).filter((value) => value.length > 0),
  );
}

// The connectors match protected accounts by id, login and email; the email comes from the
// snapshot, as the connector reported it.
export function isProtectedAccount(
  account: { external_id: string; login: string | null },
  email: string | undefined,
  protectedSet: ReadonlySet<string>,
): boolean {
  if (protectedSet.size === 0) {
    return false;
  }
  const identifiers = [account.external_id, account.login ?? undefined, email].filter(
    (identifier): identifier is string => identifier !== undefined,
  );
  return identifiers.some((identifier) => protectedSet.has(identifier.trim().toLowerCase()));
}

function pairKey(personId: string, entitlementId: string): string {
  return `${personId}:${entitlementId}`;
}

function extraKey(entitlementId: string, accountId: string): string {
  return `${entitlementId}:${accountId}`;
}

async function observeDrift(
  trx: Trx,
  systemId: string,
  targets: readonly ReconcileTarget[],
  protectedSet: ReadonlySet<string>,
  protectedPersonIds: ReadonlySet<string>,
): Promise<{ extra: Map<string, ExtraObservation>; missing: Map<string, MissingObservation> }> {
  const objects = [
    ...new Set(targets.flatMap((target) => (target.object === null ? [] : [target.object]))),
  ];
  const entitlementIds = targets.map((target) => target.id);

  const [snapshotAccountRows, accountRows, grantRows] = await Promise.all([
    trx
      .selectFrom("external_object")
      .select(["external_id", "attrs"])
      .where("system_id", "=", systemId)
      .where("kind", "=", "account")
      .execute(),
    trx
      .selectFrom("external_account")
      .select(["id", "external_id", "login", "person_id"])
      .where("system_id", "=", systemId)
      .execute(),
    trx
      .selectFrom("access_grant")
      .select(["id", "person_id", "entitlement_id", "status"])
      .where("entitlement_id", "in", entitlementIds)
      .where("status", "in", ["pending", "active", "revoking"])
      .execute(),
  ]);
  const groupRows =
    objects.length > 0
      ? await trx
          .selectFrom("external_object")
          .select("external_id")
          .where("system_id", "=", systemId)
          .where("kind", "=", "group")
          .where("external_id", "in", objects)
          .execute()
      : [];
  const membershipRows =
    objects.length > 0
      ? await trx
          .selectFrom("external_object")
          .select(["parent_external_id", "external_id", "attrs"])
          .where("system_id", "=", systemId)
          .where("kind", "=", "membership")
          .where("parent_external_id", "in", objects)
          .execute()
      : [];

  const groupsPresent = new Set(groupRows.map((row) => row.external_id));
  const snapshotAccounts = new Set(snapshotAccountRows.map((row) => row.external_id));
  const snapshotEmails = new Map(
    snapshotAccountRows.map((row) => [row.external_id, stringAttribute(row.attrs, "email")]),
  );
  const accountByExternalId = new Map(accountRows.map((row) => [row.external_id, row]));
  const accountByPersonId = new Map<string, (typeof accountRows)[number]>();
  for (const account of accountRows) {
    if (account.person_id !== null) {
      accountByPersonId.set(account.person_id, account);
    }
  }

  // object → member external id → membership attrs
  const membersByObject = new Map<string, Map<string, Json>>();
  for (const row of membershipRows) {
    const members = membersByObject.get(row.parent_external_id) ?? new Map<string, Json>();
    members.set(row.external_id, row.attrs);
    membersByObject.set(row.parent_external_id, members);
  }

  const inFlightPairs = new Set<string>();
  const activePairs = new Set<string>();
  const activeGrantsByEntitlement = new Map<string, { id: string; personId: string }[]>();
  for (const grant of grantRows) {
    const key = pairKey(grant.person_id, grant.entitlement_id);
    if (grant.status !== "active") {
      inFlightPairs.add(key);
      continue;
    }
    activePairs.add(key);
    const grants = activeGrantsByEntitlement.get(grant.entitlement_id) ?? [];
    grants.push({ id: grant.id, personId: grant.person_id });
    activeGrantsByEntitlement.set(grant.entitlement_id, grants);
  }

  const extra = new Map<string, ExtraObservation>();
  const missing = new Map<string, MissingObservation>();

  for (const target of targets) {
    const members = target.object === null ? undefined : membersByObject.get(target.object);
    const groupMissing = target.object === null || !groupsPresent.has(target.object);

    if (members) {
      for (const [externalId] of members) {
        const account = accountByExternalId.get(externalId);
        if (
          !account ||
          (account.person_id !== null && protectedPersonIds.has(account.person_id)) ||
          isProtectedAccount(account, snapshotEmails.get(account.external_id), protectedSet)
        ) {
          continue;
        }
        if (account.person_id !== null) {
          const pair = pairKey(account.person_id, target.id);
          if (inFlightPairs.has(pair) || activePairs.has(pair)) {
            continue;
          }
        }
        extra.set(extraKey(target.id, account.id), {
          entitlementId: target.id,
          accountId: account.id,
        });
      }
    }

    for (const grant of activeGrantsByEntitlement.get(target.id) ?? []) {
      if (protectedPersonIds.has(grant.personId)) {
        continue;
      }
      const account = accountByPersonId.get(grant.personId);
      if (
        account &&
        isProtectedAccount(account, snapshotEmails.get(account.external_id), protectedSet)
      ) {
        continue;
      }
      const details = missingDetails(
        groupMissing,
        account !== undefined && snapshotAccounts.has(account.external_id),
        account === undefined ? undefined : members?.get(account.external_id),
        target.expectedLevel,
      );
      if (details === undefined) {
        continue;
      }
      missing.set(grant.id, { entitlementId: target.id, details });
    }
  }

  return { extra, missing };
}

async function applyObservations(
  trx: Trx,
  input: {
    runId: string;
    entitlementIds: readonly string[];
    now: Date;
    extra: ReadonlyMap<string, ExtraObservation>;
    missing: ReadonlyMap<string, MissingObservation>;
  },
): Promise<ReconcileCounts> {
  const openDrifts = await trx
    .selectFrom("drift_event")
    .select(["id", "kind", "entitlement_id", "external_account_id", "grant_id", "details"])
    .where("resolved_at", "is", null)
    .where("entitlement_id", "in", [...input.entitlementIds])
    .execute();

  const counts: ReconcileCounts = {
    entitlementsChecked: input.entitlementIds.length,
    extraFound: input.extra.size,
    missingFound: input.missing.size,
    newExtraFound: 0,
    newMissingFound: 0,
  };

  const stillOpenExtra = new Set<string>();
  const stillOpenMissing = new Set<string>();
  const inserted: {
    run_id: string;
    entitlement_id: string;
    kind: "extra" | "missing";
    external_account_id: string | null;
    grant_id: string | null;
    detected_at: Date;
    details: string;
  }[] = [];

  const closeDisappeared = async (id: string): Promise<void> => {
    await trx
      .updateTable("drift_event")
      .set({ resolved_at: input.now, resolution: "disappeared", last_error: null })
      .where("id", "=", id)
      .execute();
  };

  for (const drift of openDrifts) {
    if (drift.kind === "extra") {
      const accountId = drift.external_account_id;
      if (accountId !== null && input.extra.has(extraKey(drift.entitlement_id, accountId))) {
        stillOpenExtra.add(extraKey(drift.entitlement_id, accountId));
        continue;
      }
      await closeDisappeared(drift.id);
      continue;
    }

    const grantId = drift.grant_id;
    const observed = grantId === null ? undefined : input.missing.get(grantId);
    if (grantId === null || observed === undefined) {
      await closeDisappeared(drift.id);
      continue;
    }
    stillOpenMissing.add(grantId);
    if (driftDetailsKey(parseDriftDetails(drift.details)) !== driftDetailsKey(observed.details)) {
      await trx
        .updateTable("drift_event")
        .set({ details: JSON.stringify(observed.details), last_error: null })
        .where("id", "=", drift.id)
        .execute();
    }
  }

  for (const [key, observation] of input.extra) {
    if (stillOpenExtra.has(key)) {
      continue;
    }
    inserted.push({
      run_id: input.runId,
      entitlement_id: observation.entitlementId,
      kind: "extra",
      external_account_id: observation.accountId,
      grant_id: null,
      detected_at: input.now,
      details: "{}",
    });
    counts.newExtraFound += 1;
  }

  for (const [grantId, observation] of input.missing) {
    if (stillOpenMissing.has(grantId)) {
      continue;
    }
    inserted.push({
      run_id: input.runId,
      entitlement_id: observation.entitlementId,
      kind: "missing",
      external_account_id: null,
      grant_id: grantId,
      detected_at: input.now,
      details: JSON.stringify(observation.details),
    });
    counts.newMissingFound += 1;
  }

  if (inserted.length > 0) {
    await trx.insertInto("drift_event").values(inserted).execute();
  }

  return counts;
}

async function enqueueEnforceTasks(
  trx: Trx,
  outbox: OutboxService,
  enforceEntitlementIds: readonly string[],
): Promise<number> {
  if (enforceEntitlementIds.length === 0) {
    return 0;
  }

  const openDrifts = await trx
    .selectFrom("drift_event")
    .leftJoin("access_grant", "access_grant.id", "drift_event.grant_id")
    .select([
      "drift_event.id",
      "drift_event.kind",
      "drift_event.grant_id",
      "drift_event.last_error",
      "access_grant.status as grant_status",
      "access_grant.expires_at as grant_expires_at",
    ])
    .where("drift_event.resolved_at", "is", null)
    .where("drift_event.entitlement_id", "in", [...enforceEntitlementIds])
    .orderBy("drift_event.id", "asc")
    .execute();

  let enforced = 0;
  for (const drift of openDrifts) {
    // Leave failed drift items until snapshot observation changes or an admin retries manually.
    if (drift.last_error !== null) {
      continue;
    }

    if (drift.kind === "extra") {
      await outbox.enqueue(trx, {
        operation: "resolve_drift",
        driftEventId: drift.id,
        requestedBy: null,
      });
      enforced += 1;
      continue;
    }

    if (drift.kind === "missing" && drift.grant_id !== null && drift.grant_status === "active") {
      await outbox.enqueue(trx, {
        operation: "sync_grant",
        grantId: drift.grant_id,
        grantStatus: "active",
        expiresAt: drift.grant_expires_at,
        requestedBy: null,
      });
      enforced += 1;
    }
  }

  return enforced;
}

export async function runSystemReconcile(
  db: DopuskDatabase,
  systemId: string,
  options: ReconcileRunOptions,
): Promise<ReconcileRunResult> {
  if (options.ceiling === "off") {
    return { status: "skipped", reason: "ceiling_off" };
  }

  const now = options.clock.now();
  const secretValues = options.secretValues ?? [];

  try {
    return await db.transaction().execute(async (trx): Promise<ReconcileRunResult> => {
      const system = await trx
        .selectFrom("target_system")
        .select(["id", "name"])
        .where("id", "=", systemId)
        .forUpdate()
        .executeTakeFirst();
      if (!system) {
        throw new AppError("not_found", `Target system ${systemId} not found`);
      }

      const run = await trx
        .insertInto("reconcile_run")
        .values({
          system_id: systemId,
          started_at: now,
          status: "running",
          ceiling: options.ceiling,
        })
        .returning("id")
        .executeTakeFirstOrThrow();

      const targets = (
        await trx
          .selectFrom("entitlement")
          .select(["id", "reconcile_mode", "external_ref"])
          .where("system_id", "=", systemId)
          .where("reconcile_mode", "!=", "off")
          .execute()
      ).map(parseTarget);
      const protectedSet = normalizeProtectedAccounts(options.protectedAccounts ?? []);
      const protectedPersonIds = new Set(options.protectedPersonIds ?? []);

      let counts: ReconcileCounts = {
        entitlementsChecked: 0,
        extraFound: 0,
        missingFound: 0,
        newExtraFound: 0,
        newMissingFound: 0,
      };
      let enforced = 0;
      if (targets.length > 0) {
        const observed = await observeDrift(
          trx,
          systemId,
          targets,
          protectedSet,
          protectedPersonIds,
        );
        counts = await applyObservations(trx, {
          runId: run.id,
          entitlementIds: targets.map((target) => target.id),
          now,
          extra: observed.extra,
          missing: observed.missing,
        });
        if (options.outbox) {
          const enforceIds = targets
            .filter(
              (target) =>
                resolveEffectiveReconcileMode({
                  entitlementMode: target.reconcileMode,
                  systemCeiling: options.ceiling,
                }).mode === "enforce",
            )
            .map((target) => target.id);
          enforced = await enqueueEnforceTasks(trx, options.outbox, enforceIds);
        }
      }

      await trx
        .updateTable("reconcile_run")
        .set({
          status: "done",
          finished_at: options.clock.now(),
          entitlements_checked: counts.entitlementsChecked,
          extra_found: counts.extraFound,
          missing_found: counts.missingFound,
          enforced,
        })
        .where("id", "=", run.id)
        .execute();

      if (options.notify && counts.newExtraFound + counts.newMissingFound > 0) {
        await options.notify(trx, {
          event: "drift.detected",
          dedupeKey: `drift.detected:${run.id}`,
          payload: {
            systemName: system.name,
            detectedAt: now.toISOString(),
            extraCount: counts.newExtraFound,
            missingCount: counts.newMissingFound,
          },
        });
      }

      return { status: "done", runId: run.id, ...counts, enforced };
    });
  } catch (error) {
    // There is no system to attach a failed run to.
    if (error instanceof AppError && error.code === "not_found") {
      throw error;
    }
    const message = redactSecrets(
      error instanceof Error ? error.message : String(error),
      secretValues,
    );
    await db
      .insertInto("reconcile_run")
      .values({
        system_id: systemId,
        started_at: now,
        finished_at: options.clock.now(),
        status: "failed",
        ceiling: options.ceiling,
        error: message,
      })
      .execute();
    return { status: "failed", error: message };
  }
}

export interface StartupReconcileAuditDeps {
  readonly config: AppConfig;
  readonly db: DopuskDatabase;
  readonly clock: Clock;
  readonly secretValues?: readonly string[];
  readonly logger?: WorkerLogger;
}

const SYSTEM_ACTOR: Actor = { kind: "system", login: "system" };

function readAuditAfterValue(details: Json): string | null {
  if (isPlainRecord(details)) {
    const after = details.after;
    return typeof after === "string" ? after : null;
  }
  return null;
}

export async function recordStartupReconcileCeilings(
  deps: StartupReconcileAuditDeps,
): Promise<void> {
  const secretValues = deps.secretValues ?? [];
  let committedTrx: Trx | undefined;

  await deps.db.transaction().execute(async (trx) => {
    committedTrx = trx;
    await sql`SELECT pg_advisory_xact_lock(hashtext('dopusk.reconcile.startup_ceilings'))`.execute(
      trx,
    );

    const lastGlobal = await trx
      .selectFrom("audit_event")
      .select(["id", "details"])
      .where("action", "=", AUDIT_ACTION.SETTINGS_CHANGED)
      .where("object_type", "=", AUDIT_OBJECT_TYPE.SETTING)
      .where(sql<boolean>`${sql.ref("details")}->>'source' = 'config'`)
      .where(sql<boolean>`${sql.ref("details")}->>'setting' = 'reconcileCeiling'`)
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirst();

    const previousGlobal = lastGlobal ? readAuditAfterValue(lastGlobal.details) : null;
    const currentGlobal = deps.config.reconcileCeiling ?? null;
    if (
      (lastGlobal === undefined && currentGlobal !== null) ||
      (lastGlobal !== undefined && previousGlobal !== currentGlobal)
    ) {
      await audit(
        trx,
        SYSTEM_ACTOR,
        {
          action: AUDIT_ACTION.SETTINGS_CHANGED,
          objectType: AUDIT_OBJECT_TYPE.SETTING,
          details: {
            source: "config",
            setting: "reconcileCeiling",
            before: previousGlobal,
            after: currentGlobal,
          },
        },
        { clock: deps.clock, secretValues },
      );
    }

    if (deps.config.systems.length === 0) {
      return;
    }

    const dbSystems = await trx
      .selectFrom("target_system")
      .select(["id", "code"])
      .where(
        "code",
        "in",
        deps.config.systems.map((system) => system.code),
      )
      .execute();
    const systemIdByCode = new Map(dbSystems.map((row) => [row.code, row.id]));

    for (const system of deps.config.systems) {
      const systemId = systemIdByCode.get(system.code);
      if (!systemId) {
        continue;
      }

      const lastSystem = await trx
        .selectFrom("audit_event")
        .select(["id", "details"])
        .where("action", "=", AUDIT_ACTION.SETTINGS_CHANGED)
        .where("object_type", "=", AUDIT_OBJECT_TYPE.TARGET_SYSTEM)
        .where("object_id", "=", systemId)
        .where(sql<boolean>`${sql.ref("details")}->>'source' = 'config'`)
        .orderBy("id", "desc")
        .limit(1)
        .executeTakeFirst();

      const previousSystem = lastSystem ? readAuditAfterValue(lastSystem.details) : null;
      const currentSystem = getEffectiveSystemCeiling(
        system.reconcileCeiling,
        deps.config.reconcileCeiling,
      );
      if (previousSystem !== currentSystem) {
        await audit(
          trx,
          SYSTEM_ACTOR,
          {
            action: AUDIT_ACTION.SETTINGS_CHANGED,
            objectType: AUDIT_OBJECT_TYPE.TARGET_SYSTEM,
            objectId: Number(systemId),
            details: {
              source: "config",
              systemCode: system.code,
              configuredCeiling: system.reconcileCeiling,
              before: previousSystem,
              after: currentSystem,
            },
          },
          { clock: deps.clock, secretValues },
        );
      }
    }
  });

  if (committedTrx) {
    flushTransactionAuditLogs(committedTrx, deps.logger);
  }
}
