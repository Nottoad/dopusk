import { type ConnectorErrorReason, connectorErrorReasonSchema } from "@dopusk/contract";
import type { DB, DopuskDatabase } from "@dopusk/db";
import { sql, type Transaction } from "kysely";

export async function lastRevokeErrors(
  db: DopuskDatabase | Transaction<DB>,
  ids: readonly string[],
): Promise<Map<string, ConnectorErrorReason>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectFrom("outbox_task")
    .distinctOn("grant_id")
    .select(["grant_id", "status", "result", "last_error"])
    .where("operation", "=", "sync_grant")
    .where("grant_id", "in", [...ids])
    .where(sql<boolean>`idempotency_key LIKE ('sync_grant:' || grant_id::text || ':revoking:%')`)
    .orderBy("grant_id")
    .orderBy("id", "desc")
    .execute();
  const errors = new Map<string, ConnectorErrorReason>();
  for (const row of rows) {
    if (row.status !== "failed" || row.grant_id === null) continue;
    const result =
      row.result !== null && typeof row.result === "object" && !Array.isArray(row.result)
        ? row.result
        : undefined;
    const code = connectorErrorReasonSchema.safeParse(result?.code);
    const fallback = connectorErrorReasonSchema.safeParse(row.last_error);
    errors.set(
      row.grant_id,
      code.success
        ? code.data
        : result?.kind === "retryable"
          ? "system_unavailable"
          : fallback.success
            ? fallback.data
            : "unknown",
    );
  }
  return errors;
}
