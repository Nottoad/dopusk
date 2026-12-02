import {
  type AgentScope,
  type AgentTokenLookup,
  AppError,
  type Clock,
  isUserBanned,
} from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { sql } from "kysely";

interface AgentTokenRow {
  id: string;
  person_id: string;
  login: string;
  status: string;
  role: string;
  banned: boolean;
  ban_expires: Date | null;
  expires_at: Date;
  revoked_at: Date | null;
  scopes: string[];
}

export function createPgAgentTokenLookup(db: DopuskDatabase): AgentTokenLookup {
  return async (digest) => {
    const {
      rows: [row],
    } = await sql<AgentTokenRow>`
      SELECT t.id, p.id AS person_id, p.login, p.status, u.role, u.banned, u.ban_expires,
             t.expires_at, t.revoked_at, t.scopes
      FROM agent_token t
      JOIN auth_user u ON u.id = t.auth_user_id AND u.person_id = t.person_id
      JOIN person p ON p.id = t.person_id
      WHERE t.token_hash = ${digest}
    `.execute(db);
    return row
      ? {
          id: row.id,
          personId: Number(row.person_id),
          login: row.login,
          personStatus: row.status,
          role: row.role,
          banned: row.banned,
          banExpires: row.ban_expires,
          expiresAt: row.expires_at,
          revokedAt: row.revoked_at,
          scopes: row.scopes,
        }
      : null;
  };
}

export function registerAgentToken(
  db: DopuskDatabase,
  clock: Clock,
  input: { personId: number; digest: string; scopes: readonly AgentScope[]; ttlDays: number },
): Promise<{ id: string; expires_at: Date }> {
  return db.transaction().execute(async (trx) => {
    const personId = String(input.personId);
    const person = await trx
      .selectFrom("person")
      .select(["kind", "status"])
      .where("id", "=", personId)
      .forUpdate()
      .executeTakeFirst();
    const user = await trx
      .selectFrom("auth_user")
      .select(["id", "role", "banned", "ban_expires"])
      .where("person_id", "=", personId)
      .forUpdate()
      .executeTakeFirst();
    const now = clock.now();
    if (
      person?.status !== "active" ||
      person.kind === "service" ||
      !user ||
      (user.role !== "user" && user.role !== "admin") ||
      isUserBanned(user.banned, user.ban_expires, now)
    ) {
      throw new AppError("forbidden", "The person must have an active user identity");
    }

    const expiresAt = new Date(now.getTime() + input.ttlDays * 86_400_000);
    const {
      rows: [inserted],
    } = await sql<{ id: string; expires_at: Date }>`
      INSERT INTO agent_token (person_id, auth_user_id, token_hash, scopes, created_at, expires_at)
      VALUES (${personId}, ${user.id}, ${input.digest}, ${input.scopes}::text[], ${now}, ${expiresAt})
      RETURNING id, expires_at
    `.execute(trx);
    if (!inserted) {
      throw new AppError("internal", "Token could not be registered");
    }
    return inserted;
  });
}

export async function revokeAgentToken(
  db: DopuskDatabase,
  clock: Clock,
  id: string,
): Promise<void> {
  const { rows } = await sql<{ id: string }>`
    UPDATE agent_token SET revoked_at = COALESCE(revoked_at, ${clock.now()})
    WHERE id = ${id} RETURNING id
  `.execute(db);
  if (rows.length === 0) {
    throw new AppError("not_found", "Token ID not found");
  }
}
