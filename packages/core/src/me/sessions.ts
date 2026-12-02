import type { MySessionsResponse, RevokeSessionsResponse } from "@dopusk/contract";
import type { DopuskDatabase } from "@dopusk/db";
import { AUDIT_ACTION, AUDIT_OBJECT_TYPE, auditedTransaction } from "../audit";
import type { UserActor } from "../auth";
import type { Clock } from "../clock";
import { AppError } from "../errors";

function currentSessionId(actor: UserActor): string {
  if (!actor.sessionId) {
    throw new AppError("forbidden", "User session required", { reason: "session_required" });
  }
  return actor.sessionId;
}

export async function listMySessions(
  db: DopuskDatabase,
  actor: UserActor,
  clock: Clock,
): Promise<MySessionsResponse> {
  const sessionId = currentSessionId(actor);
  const rows = await db
    .selectFrom("auth_session")
    .select(["id", "created_at", "expires_at", "ip_address", "user_agent"])
    .where("user_id", "=", actor.userId)
    .where("expires_at", ">", clock.now())
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .execute();
  const items = rows.map((row) => ({
    id: row.id,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
    ...(row.ip_address !== null ? { ipAddress: row.ip_address } : {}),
    ...(row.user_agent !== null ? { userAgent: row.user_agent } : {}),
    current: row.id === sessionId,
  }));
  items.sort((a, b) => Number(b.current) - Number(a.current));
  return { items };
}

export async function revokeMySessions(
  db: DopuskDatabase,
  actor: UserActor,
  options: {
    clock: Clock;
    correlationId?: string;
    secretValues?: readonly string[];
    sessionId?: string;
  },
): Promise<RevokeSessionsResponse> {
  const current = currentSessionId(actor);
  return auditedTransaction(
    db,
    {
      actor,
      clock: options.clock,
      correlationId: options.correlationId,
      secretValues: options.secretValues,
    },
    async ({ trx, audit }) => {
      if (options.sessionId) {
        const target = await trx
          .selectFrom("auth_session")
          .select("id")
          .where("user_id", "=", actor.userId)
          .where("id", "=", options.sessionId)
          .forUpdate()
          .executeTakeFirst();
        if (!target) throw new AppError("not_found", "Session not found");
        if (target.id === current)
          throw new AppError("conflict", "Cannot revoke the current session", {
            reason: "current_session",
          });
      }
      let query = trx
        .deleteFrom("auth_session")
        .where("user_id", "=", actor.userId)
        .where("id", "!=", current);
      if (options.sessionId) query = query.where("id", "=", options.sessionId);
      else query = query.where("expires_at", ">", options.clock.now());
      const deleted = await query.returning("id").execute();
      const revoked = deleted.length;
      const receipt = await audit({
        action: AUDIT_ACTION.USER_SESSIONS_REVOKED,
        objectType: AUDIT_OBJECT_TYPE.AUTH_USER,
        details: {
          userId: actor.userId,
          personId: actor.personId,
          self: true,
          revoked,
          ...(options.sessionId ? { sessionId: options.sessionId } : {}),
        },
      });
      return { result: { revoked }, audit: receipt };
    },
  );
}
