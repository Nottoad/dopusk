import { type AppConfig, systemClock } from "@dopusk/config";
import type { CompleteSetupResponse, SetupStateResponse } from "@dopusk/contract";
import type { DB, DopuskDatabase } from "@dopusk/db";
import type { Transaction } from "kysely";
import type { Actor } from "../actor";
import {
  AUDIT_ACTION,
  AUDIT_OBJECT_TYPE,
  type AuditLogger,
  audit,
  flushTransactionAuditLogs,
} from "../audit";
import { requireAdmin } from "../auth";
import type { Clock } from "../clock";
import { AppError } from "../errors";
import { countActiveAdmins } from "../roles";
import { listAdminSystems } from "../snapshot";

export const SETUP_KEY = "setup";

const MIN_ADMINS = 2;

export type SetupDb = DopuskDatabase | Transaction<DB>;

export interface SetupOptions {
  clock?: Clock;
  secretValues?: readonly string[];
}

export interface CompleteSetupOptions extends SetupOptions {
  correlationId?: string;
  logger?: AuditLogger;
}

type SetupProgress = Omit<SetupStateResponse, "completedAt" | "completedBy">;

function toCount(value: string | number | bigint): number {
  return Number(value);
}

async function loadProgress(
  db: SetupDb,
  admin: Actor,
  config: AppConfig,
  options: SetupOptions,
): Promise<SetupProgress> {
  const clock = options.clock ?? systemClock;

  const [{ items: systems }, admins, perSystem, notRequestable, withoutOwners] = await Promise.all([
    listAdminSystems(db, admin, config, options.secretValues),
    countActiveAdmins(db, clock),
    db
      .selectFrom("entitlement")
      .innerJoin("target_system", "target_system.id", "entitlement.system_id")
      .select(["target_system.code as system"])
      .select((eb) => eb.fn.countAll<string>().as("entitlements"))
      .where("entitlement.retired_at", "is", null)
      .groupBy("target_system.code")
      .orderBy("target_system.code", "asc")
      .execute(),
    db
      .selectFrom("entitlement")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("retired_at", "is", null)
      .where("is_requestable", "=", false)
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("entitlement")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("retired_at", "is", null)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom("system_owner")
              .select("system_owner.person_id")
              .whereRef("system_owner.system_id", "=", "entitlement.system_id"),
          ),
        ),
      )
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom("entitlement_owner")
              .select("entitlement_owner.person_id")
              .whereRef("entitlement_owner.entitlement_id", "=", "entitlement.id"),
          ),
        ),
      )
      .executeTakeFirstOrThrow(),
  ]);

  const bySystem = perSystem.map((row) => ({
    system: row.system,
    entitlements: toCount(row.entitlements),
  }));
  const entitlements = bySystem.reduce((sum, row) => sum + row.entitlements, 0);
  const readySystems = systems.filter(
    (system) => system.lastCheck?.ok === true && !system.snapshotMissing,
  ).length;
  const withoutOwnersCount = toCount(withoutOwners.count);

  const systemsOpen = systems.length === 0 || readySystems < systems.length;
  const importOpen = entitlements === 0;
  const peopleOpen = admins < MIN_ADMINS || withoutOwnersCount > 0;

  return {
    openSteps: [systemsOpen, importOpen, peopleOpen].filter(Boolean).length,
    systems: { total: systems.length, ready: readySystems },
    catalog: {
      entitlements,
      notRequestable: toCount(notRequestable.count),
      withoutOwners: withoutOwnersCount,
      bySystem,
    },
    admins,
  };
}

async function loadCompletion(db: SetupDb): Promise<CompleteSetupResponse | undefined> {
  const row = await db
    .selectFrom("setting")
    .innerJoin("person", "person.id", "setting.updated_by")
    .select(["setting.value", "person.id", "person.login", "person.full_name"])
    .where("setting.key", "=", SETUP_KEY)
    .executeTakeFirst();
  if (!row) {
    return undefined;
  }

  const completedAt =
    typeof row.value === "object" &&
    row.value !== null &&
    !Array.isArray(row.value) &&
    typeof row.value.completedAt === "string"
      ? row.value.completedAt
      : undefined;
  if (completedAt === undefined) {
    throw new AppError("internal", "Stored setup state is invalid");
  }
  return {
    completedAt,
    completedBy: { id: Number(row.id), login: row.login, fullName: row.full_name },
  };
}

export async function getSetupState(
  db: SetupDb,
  actor: Actor | null,
  config: AppConfig,
  options: SetupOptions = {},
): Promise<SetupStateResponse> {
  const admin = requireAdmin(actor);
  const [progress, completion] = await Promise.all([
    loadProgress(db, admin, config, options),
    loadCompletion(db),
  ]);
  return { ...progress, ...completion };
}

export async function completeSetup(
  db: DopuskDatabase,
  actor: Actor | null,
  config: AppConfig,
  options: CompleteSetupOptions = {},
): Promise<CompleteSetupResponse> {
  const admin = requireAdmin(actor);
  const clock = options.clock ?? systemClock;
  const now = clock.now();
  const correlationId = options.correlationId ?? crypto.randomUUID();
  let committedTrx: Transaction<DB> | undefined;
  let recorded = false;

  const completion = await db.transaction().execute(async (trx) => {
    committedTrx = trx;

    const stored = await loadCompletion(trx);
    if (stored) {
      return stored;
    }

    const { openSteps } = await loadProgress(trx, admin, config, options);
    const inserted = await trx
      .insertInto("setting")
      .values({
        key: SETUP_KEY,
        value: JSON.stringify({ completedAt: now.toISOString() }),
        updated_at: now,
        updated_by: String(admin.personId),
      })
      .onConflict((oc) => oc.column("key").doNothing())
      .returning("key")
      .executeTakeFirst();

    // No row back means a concurrent call completed setup first: report its state, record nothing.
    if (inserted) {
      await audit(
        trx,
        admin,
        {
          action: AUDIT_ACTION.SETUP_COMPLETED,
          objectType: AUDIT_OBJECT_TYPE.SETTING,
          correlationId,
          details: { openSteps },
        },
        { clock, correlationId, secretValues: options.secretValues },
      );
      recorded = true;
    }

    const state = await loadCompletion(trx);
    if (!state) {
      throw new AppError("internal", "Stored setup state is invalid");
    }
    return state;
  });

  if (recorded && committedTrx) {
    flushTransactionAuditLogs(committedTrx, options.logger);
  }
  return completion;
}
