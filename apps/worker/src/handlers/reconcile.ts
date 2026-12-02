import { type AppConfig, getEffectiveSystemCeiling, systemClock } from "@dopusk/config";
import {
  DEFAULT_GITLAB_PROTECTED_ACCOUNTS,
  GITLAB_CONNECTOR_TYPE,
} from "@dopusk/connector-gitlab/schema";
import {
  type Clock,
  createOutbox,
  isUserBanned,
  normalizeProtectedAccounts,
  type OutboxHandlerContext,
  type OutboxRegistry,
  runSystemReconcile,
  type WorkerLogger,
} from "@dopusk/core";
import type { DopuskDatabase, Json, JsonValue } from "@dopusk/db";
import { createNotifier } from "@dopusk/notify";
import type { PgBoss } from "pg-boss";

type DbTransaction = Parameters<
  Parameters<ReturnType<DopuskDatabase["transaction"]>["execute"]>[0]
>[0];

export type WorkerReconcileDb = DopuskDatabase | DbTransaction;

export interface ReconcileHandlerDeps {
  config: AppConfig;
  boss: PgBoss;
  // Optional extra protected accounts merged with per-system lists.
  protectedAccounts?: readonly string[];
  secretValues?: readonly string[];
  logger?: WorkerLogger;
}

export function isSnapshotTokenAccount(attrs: Json | null | undefined): boolean {
  return (
    attrs !== null &&
    attrs !== undefined &&
    typeof attrs === "object" &&
    !Array.isArray(attrs) &&
    attrs.tokenAccount === true
  );
}

function readSnapshotStringAttr(attrs: Json | null | undefined, key: string): string | undefined {
  if (attrs === null || attrs === undefined || typeof attrs !== "object" || Array.isArray(attrs)) {
    return undefined;
  }
  const value = (attrs as Record<string, unknown>)[key];
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export interface DefaultProtectedAccounts {
  readonly identifiers: readonly string[];
  readonly adminPersonIds: ReadonlySet<string>;
  readonly adminEmails: ReadonlySet<string>;
  readonly tokenAccountExternalIds: ReadonlySet<string>;
}

export async function loadDefaultProtectedAccounts(
  db: WorkerReconcileDb,
  config: AppConfig,
  systemId: string,
  clock: Clock = systemClock,
): Promise<DefaultProtectedAccounts> {
  const now = clock.now();
  const [adminRows, snapshotAccountRows] = await Promise.all([
    db
      .selectFrom("auth_user")
      .leftJoin("person", "person.id", "auth_user.person_id")
      .select([
        "auth_user.email as auth_email",
        "auth_user.person_id as person_id",
        "auth_user.banned as banned",
        "auth_user.ban_expires as ban_expires",
        "person.email as person_email",
        "person.status as person_status",
      ])
      .where("auth_user.role", "=", "admin")
      .execute(),
    db
      .selectFrom("external_object")
      .select(["external_id", "name", "attrs"])
      .where("system_id", "=", systemId)
      .where("kind", "=", "account")
      .where("parent_external_id", "=", "")
      .execute(),
  ]);

  const adminPersonIds = new Set<string>();
  const adminEmails = new Set<string>();
  const identifiers: string[] = [];

  for (const row of adminRows) {
    if (row.person_status === "disabled") {
      continue;
    }
    if (isUserBanned(row.banned, row.ban_expires, now)) {
      continue;
    }
    if (row.person_id !== null) {
      adminPersonIds.add(row.person_id);
    }
    for (const email of [row.auth_email, row.person_email]) {
      const normalized = email?.trim().toLowerCase();
      if (normalized) {
        adminEmails.add(normalized);
        identifiers.push(normalized);
      }
    }
  }

  if (adminRows.length === 0 && config.bootstrapAdmin) {
    const bootstrap = config.bootstrapAdmin.trim().toLowerCase();
    if (bootstrap.length > 0) {
      adminEmails.add(bootstrap);
      identifiers.push(bootstrap);
    }
  }

  if (adminPersonIds.size > 0) {
    const adminExtAccounts = await db
      .selectFrom("external_account")
      .select(["external_id", "login"])
      .where("system_id", "=", systemId)
      .where("person_id", "in", [...adminPersonIds])
      .execute();
    for (const account of adminExtAccounts) {
      identifiers.push(account.external_id);
      if (account.login !== null) {
        identifiers.push(account.login);
      }
    }
  }

  const tokenAccountExternalIds = new Set<string>();
  for (const row of snapshotAccountRows) {
    if (!isSnapshotTokenAccount(row.attrs)) {
      continue;
    }
    tokenAccountExternalIds.add(row.external_id);
    identifiers.push(row.external_id);
    if (row.name !== null) {
      identifiers.push(row.name);
    }
    const login = readSnapshotStringAttr(row.attrs, "login");
    if (login !== undefined) {
      identifiers.push(login);
    }
    const email = readSnapshotStringAttr(row.attrs, "email");
    if (email !== undefined) {
      identifiers.push(email);
    }
  }

  return {
    identifiers,
    adminPersonIds,
    adminEmails,
    tokenAccountExternalIds,
  };
}

export function protectedAccountsForSystem(
  config: AppConfig,
  systemCode: string,
  globalAccounts: readonly string[],
): readonly string[] {
  const system = config.systems.find((entry) => entry.code === systemCode);
  if (!system) {
    return [];
  }
  const configured = system.connection.protectedAccounts;
  const perSystem = Array.isArray(configured)
    ? configured.filter((value): value is string => typeof value === "string")
    : [];
  const defaults =
    system.type === GITLAB_CONNECTOR_TYPE ? [...DEFAULT_GITLAB_PROTECTED_ACCOUNTS] : [];
  return [...new Set([...defaults, ...perSystem, ...globalAccounts])]
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value.length > 0);
}

export async function loadProtectedAccountsForSystem(
  db: WorkerReconcileDb,
  config: AppConfig,
  systemId: string,
  systemCode: string,
  globalAccounts: readonly string[],
  clock: Clock = systemClock,
): Promise<readonly string[]> {
  const configured = protectedAccountsForSystem(config, systemCode, globalAccounts);
  const defaults = await loadDefaultProtectedAccounts(db, config, systemId, clock);
  return [...normalizeProtectedAccounts([...configured, ...defaults.identifiers])];
}

export function withReconcileAfterSnapshot(
  registry: OutboxRegistry,
  deps: ReconcileHandlerDeps,
): OutboxRegistry {
  const snapshot = registry.getInternal("refresh_snapshot");
  if (!snapshot) {
    return registry;
  }

  const secretValues = deps.secretValues ?? [];
  const globalProtectedAccounts = deps.protectedAccounts ?? [];
  const outbox = createOutbox({ boss: deps.boss, outboxConfig: deps.config.outbox });
  const notifier = createNotifier({
    boss: deps.boss,
    config: deps.config,
    outboxConfig: deps.config.outbox,
  });

  const reconcile = async (ctx: OutboxHandlerContext, systemId: string): Promise<void> => {
    const system = await ctx.db
      .selectFrom("target_system")
      .select(["code"])
      .where("id", "=", systemId)
      .executeTakeFirst();
    const systemConfig = system && deps.config.systems.find((entry) => entry.code === system.code);
    if (!systemConfig) {
      return;
    }

    const defaults = await loadDefaultProtectedAccounts(ctx.db, deps.config, systemId, ctx.clock);
    const configured = protectedAccountsForSystem(
      deps.config,
      system.code,
      globalProtectedAccounts,
    );
    const protectedAccounts = [
      ...normalizeProtectedAccounts([...configured, ...defaults.identifiers]),
    ];

    const result = await runSystemReconcile(ctx.db, systemId, {
      clock: ctx.clock,
      ceiling: getEffectiveSystemCeiling(
        systemConfig.reconcileCeiling,
        deps.config.reconcileCeiling,
      ),
      protectedAccounts,
      protectedPersonIds: [...defaults.adminPersonIds],
      outbox,
      notify: (trx, event) => notifier.notify(trx, event),
      secretValues,
    });
    if (result.status === "failed") {
      deps.logger?.error("reconcile run failed", { system: system.code, error: result.error });
    }
  };

  return {
    register: (operation, registration) => registry.register(operation, registration),
    has: (operation) => registry.has(operation),
    operations: () => registry.operations(),
    getInternal: (operation) =>
      operation === "refresh_snapshot"
        ? {
            execute: async (row, ctx): Promise<JsonValue | undefined> => {
              const result = await snapshot.execute(row, ctx);
              if (row.system_id !== null) {
                await reconcile(ctx, row.system_id);
              }
              return result === undefined ? undefined : result;
            },
            ...(snapshot.onFailure ? { onFailure: snapshot.onFailure } : {}),
          }
        : registry.getInternal(operation),
  };
}
