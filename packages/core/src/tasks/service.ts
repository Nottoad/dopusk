import {
  type ConnectorErrorReason,
  connectorErrorReasonSchema,
  type OutboxOperation,
  type OutboxStatus,
  type TaskAccepted,
  type TaskResponse,
} from "@dopusk/contract";
import type { DopuskDatabase, Json } from "@dopusk/db";
import { sql } from "kysely";
import type { PgBoss } from "pg-boss";
import type { Actor } from "../actor";
import { requireAdmin, requireAuth } from "../auth";
import { AppError } from "../errors";
import { type EnqueueOptions, enqueueOutboxTask, type OutboxJobOptions } from "../outbox";

const POSITIVE_INT_RE = /^[1-9]\d*$/;
const MAX_PG_BIGINT = 9_223_372_036_854_775_807n;
const CONNECTOR_ERROR_REASON_SET: ReadonlySet<string> = new Set(connectorErrorReasonSchema.options);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isConnectorErrorReason(value: unknown): value is ConnectorErrorReason {
  return typeof value === "string" && CONNECTOR_ERROR_REASON_SET.has(value);
}

function toIsoString(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function normalizeTaskId(rawId: number | string): string {
  if (typeof rawId === "number") {
    if (!Number.isSafeInteger(rawId) || rawId <= 0) {
      throw new AppError("validation", "Invalid task ID", {
        issues: [{ path: "id", message: "Expected a positive integer" }],
      });
    }
    return String(rawId);
  }

  const trimmed = rawId.trim();
  if (!POSITIVE_INT_RE.test(trimmed) || BigInt(trimmed) > MAX_PG_BIGINT) {
    throw new AppError("validation", "Invalid task ID", {
      issues: [{ path: "id", message: "Expected a positive integer" }],
    });
  }
  return trimmed;
}

async function resolveFailedTaskReason(
  db: DopuskDatabase,
  taskId: string,
  operation: string,
  lastError: string | null,
  taskResult: Json | null,
): Promise<ConnectorErrorReason> {
  if (isPlainRecord(taskResult)) {
    if (isConnectorErrorReason(taskResult.code)) {
      return taskResult.code;
    }
    if (taskResult.kind === "retryable") {
      return "system_unavailable";
    }
    if (taskResult.kind === "permanent") {
      return isConnectorErrorReason(lastError) ? lastError : "unknown";
    }
  }

  let jobOutput: { kind: string | null; code: string | null } | undefined;
  try {
    const query = await sql<{ kind: string | null; code: string | null }>`
      SELECT output->>'kind' AS kind, output->>'code' AS code
      FROM pgboss.job
      WHERE name = ${operation}
        AND data->>'taskId' = ${taskId}
        AND state = 'failed'
      ORDER BY completed_on DESC
      LIMIT 1
    `.execute(db);
    jobOutput = query.rows[0];
  } catch {
    // Fallback below when pg-boss job metadata is unavailable.
  }

  if (isConnectorErrorReason(jobOutput?.code)) {
    return jobOutput.code;
  }
  if (isConnectorErrorReason(lastError)) {
    return lastError;
  }
  if (jobOutput?.kind === "retryable") {
    return "system_unavailable";
  }
  return "unknown";
}

export async function getTaskStatus(
  db: DopuskDatabase,
  actor: Actor | null,
  taskId: number | string,
): Promise<TaskResponse> {
  const authed = requireAuth(actor);
  const normalizedId = normalizeTaskId(taskId);

  const row = await db
    .selectFrom("outbox_task")
    .select([
      "id",
      "operation",
      "status",
      "attempts",
      "result",
      "last_error",
      "requested_by",
      "created_at",
      "finished_at",
    ])
    .where("id", "=", normalizedId)
    .executeTakeFirst();

  if (!row) {
    throw new AppError("not_found", "Task not found");
  }

  const isAdmin = authed.kind === "user" && authed.role === "admin";
  const isRequester =
    authed.kind === "user" &&
    row.requested_by !== null &&
    Number(row.requested_by) === authed.personId;

  if (!isAdmin && !isRequester) {
    throw new AppError("forbidden", "Task access forbidden", { reason: "task_requester_only" });
  }

  const status = row.status as OutboxStatus;
  const error =
    status === "failed"
      ? await resolveFailedTaskReason(db, String(row.id), row.operation, row.last_error, row.result)
      : undefined;

  return {
    id: Number(row.id),
    operation: row.operation as OutboxOperation,
    status,
    attempts: row.attempts,
    ...(status === "done" && isPlainRecord(row.result) ? { result: row.result } : {}),
    ...(error !== undefined ? { error } : {}),
    createdAt: toIsoString(row.created_at),
    ...(row.finished_at !== null ? { finishedAt: toIsoString(row.finished_at) } : {}),
  };
}

async function enqueueAdminSystemTask(
  db: DopuskDatabase,
  boss: PgBoss,
  actor: Actor | null,
  systemCode: string,
  operation: "refresh_snapshot" | "check_connection",
  options?: EnqueueOptions & OutboxJobOptions,
): Promise<TaskAccepted> {
  const admin = requireAdmin(actor);
  const trimmedCode = systemCode.trim();
  if (trimmedCode.length === 0) {
    throw new AppError("validation", "System code is required", {
      issues: [{ path: "code", message: "System code is required" }],
    });
  }

  const task = await db.transaction().execute(async (trx) => {
    const system = await trx
      .selectFrom("target_system")
      .select(["id"])
      .where("code", "=", trimmedCode)
      .executeTakeFirst();

    if (!system) {
      throw new AppError("not_found", `System "${trimmedCode}" not found`);
    }

    return enqueueOutboxTask(
      trx,
      boss,
      {
        operation,
        systemId: system.id,
        requestedBy: admin.personId,
        ...(options?.priority !== undefined ? { priority: options.priority } : {}),
        ...(options?.idempotencyKey !== undefined
          ? { idempotencyKey: options.idempotencyKey }
          : {}),
        ...(options?.retryLimit !== undefined ? { retryLimit: options.retryLimit } : {}),
        ...(options?.retryDelaySeconds !== undefined
          ? { retryDelaySeconds: options.retryDelaySeconds }
          : {}),
        ...(options?.retryDelayMaxSeconds !== undefined
          ? { retryDelayMaxSeconds: options.retryDelayMaxSeconds }
          : {}),
        ...(options?.retryBackoff !== undefined ? { retryBackoff: options.retryBackoff } : {}),
        ...(options?.expireInSeconds !== undefined
          ? { expireInSeconds: options.expireInSeconds }
          : {}),
        ...(options?.deleteAfterSeconds !== undefined
          ? { deleteAfterSeconds: options.deleteAfterSeconds }
          : {}),
        ...(options?.retentionSeconds !== undefined
          ? { retentionSeconds: options.retentionSeconds }
          : {}),
      },
      options,
    );
  });

  return { taskId: Number(task.id) };
}

export async function requestSystemRefresh(
  db: DopuskDatabase,
  boss: PgBoss,
  actor: Actor | null,
  systemCode: string,
  options?: EnqueueOptions & OutboxJobOptions,
): Promise<TaskAccepted> {
  return enqueueAdminSystemTask(db, boss, actor, systemCode, "refresh_snapshot", options);
}

export async function requestSystemCheck(
  db: DopuskDatabase,
  boss: PgBoss,
  actor: Actor | null,
  systemCode: string,
  options?: EnqueueOptions & OutboxJobOptions,
): Promise<TaskAccepted> {
  return enqueueAdminSystemTask(db, boss, actor, systemCode, "check_connection", options);
}
