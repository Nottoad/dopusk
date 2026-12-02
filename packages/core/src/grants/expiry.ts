import { systemClock } from "@dopusk/config";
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
import type { Clock } from "../clock";
import { cancelPendingExtensions, ExtensionBusyError, type ExtensionNotifier } from "../extension";
import type { OutboxService } from "../outbox";

const SYSTEM_ACTOR: Actor = { kind: "system", login: "system" };

export interface ExpiryRunOptions {
  clock?: Clock;
  correlationId?: string;
  logger?: AuditLogger;
  secretValues?: readonly string[];
  outbox: OutboxService;
  notify?: ExtensionNotifier;
}

export interface ExpiryRunResult {
  scanned: number;
  transitioned: number;
}

async function expireSingleGrant(
  db: DopuskDatabase,
  grantId: string,
  now: Date,
  correlationId: string,
  options: ExpiryRunOptions,
): Promise<boolean> {
  const clock = options.clock ?? systemClock;
  let committedTrx: Transaction<DB> | undefined;

  const expiry = db.transaction().execute(async (trx) => {
    committedTrx = trx;
    const grant = await trx
      .selectFrom("access_grant")
      .select(["id", "person_id", "entitlement_id", "status", "expires_at"])
      .where("id", "=", grantId)
      .forUpdate()
      .skipLocked()
      .executeTakeFirst();

    if (
      grant?.status !== "active" ||
      grant.expires_at === null ||
      grant.expires_at.getTime() > now.getTime()
    ) {
      return false;
    }

    await trx
      .updateTable("access_grant")
      .set({ status: "revoking", revoke_reason: "expired" })
      .where("id", "=", grant.id)
      .execute();

    await options.outbox.enqueue(trx, {
      operation: "sync_grant",
      grantId: grant.id,
      grantStatus: "revoking",
      expiresAt: grant.expires_at,
      requestedBy: null,
    });

    if (options.notify) {
      await cancelPendingExtensions(trx, grant.id, {
        now,
        notify: options.notify,
        record: (input) =>
          audit(trx, SYSTEM_ACTOR, input, {
            clock,
            correlationId,
            secretValues: options.secretValues,
          }),
      });
    }

    const [entitlement, person] = await Promise.all([
      trx
        .selectFrom("entitlement")
        .innerJoin("target_system", "target_system.id", "entitlement.system_id")
        .select((eb) => [
          "entitlement.id",
          "entitlement.code",
          "entitlement.name",
          eb.ref("target_system.code").as("system_code"),
          eb.ref("target_system.name").as("system_name"),
        ])
        .where("entitlement.id", "=", grant.entitlement_id)
        .executeTakeFirstOrThrow(),
      trx
        .selectFrom("person")
        .select(["id", "login", "full_name"])
        .where("id", "=", grant.person_id)
        .executeTakeFirstOrThrow(),
    ]);

    await audit(
      trx,
      SYSTEM_ACTOR,
      {
        action: AUDIT_ACTION.GRANT_REVOKED,
        objectType: AUDIT_OBJECT_TYPE.ACCESS_GRANT,
        objectId: Number(grant.id),
        correlationId,
        details: {
          systemCode: entitlement.system_code,
          systemName: entitlement.system_name,
          entitlementId: Number(entitlement.id),
          entitlementCode: entitlement.code,
          entitlementName: entitlement.name,
          personId: Number(person.id),
          personLogin: person.login,
          personName: person.full_name,
          status: "revoking",
          reason: "expired",
        },
      },
      {
        clock,
        correlationId,
        secretValues: options.secretValues,
      },
    );

    return true;
  });
  // A pending extension held by a concurrent decision rolls the expiry back; the next run expires
  // the grant, as it does a grant whose lock another transaction holds.
  const transitioned = await expiry.catch((error: unknown) => {
    if (error instanceof ExtensionBusyError) {
      return false;
    }
    throw error;
  });

  if (transitioned && committedTrx) {
    flushTransactionAuditLogs(committedTrx, options.logger);
  }
  return transitioned;
}

export async function expireGrants(
  db: DopuskDatabase,
  options: ExpiryRunOptions,
): Promise<ExpiryRunResult> {
  const clock = options.clock ?? systemClock;
  const now = clock.now();
  const correlationId = options.correlationId ?? crypto.randomUUID();

  const candidates = await db
    .selectFrom("access_grant")
    .select("id")
    .where("status", "=", "active")
    .where("expires_at", "is not", null)
    .where("expires_at", "<=", now)
    .orderBy("id", "asc")
    .execute();

  let transitioned = 0;
  for (const candidate of candidates) {
    if (await expireSingleGrant(db, candidate.id, now, correlationId, options)) {
      transitioned += 1;
    }
  }

  return { scanned: candidates.length, transitioned };
}

export async function countExpiredUnrevokedGrants(
  db: DopuskDatabase,
  clock: Clock = systemClock,
): Promise<number> {
  const now = clock.now();
  const row = await db
    .selectFrom("access_grant")
    .select((eb) => eb.fn.count<string>("id").as("cnt"))
    .where("status", "in", ["active", "revoking"])
    .where("expires_at", "is not", null)
    .where("expires_at", "<=", now)
    .executeTakeFirst();

  return Number(row?.cnt ?? 0);
}
