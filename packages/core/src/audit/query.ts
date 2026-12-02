import {
  type AuditEvent,
  type AuditListQuery,
  type AuditListResponse,
  auditActionSchema,
  auditObjectTypeSchema,
  DEFAULT_LIST_LIMIT,
  MAX_LIST_LIMIT,
} from "@dopusk/contract";
import type { DopuskDatabase } from "@dopusk/db";
import { sql } from "kysely";
import type { Actor, ActorKind } from "../actor";
import { requireAdmin } from "../auth";
import { AppError } from "../errors";

interface AuditCursorPayload {
  occurredAt: string;
  id: string;
}

const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_CURSOR_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:Z|([+-])(\d{2}):(\d{2}))$/;
const POSITIVE_INT_RE = /^[1-9]\d*$/;
const MAX_PG_BIGINT = 9_223_372_036_854_775_807n;

function assertNoNulByte(value: string, path: string): string {
  if (value.includes("\0")) {
    throw new AppError("validation", `Invalid ${path} filter`, {
      issues: [{ path, message: "Must not contain NUL bytes" }],
    });
  }
  return value;
}

function isValidCursorTimestamp(value: string): boolean {
  const match = ISO_CURSOR_DATETIME_RE.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offsetHour = match[9] !== undefined ? Number(match[9]) : 0;
  const offsetMinute = match[10] !== undefined ? Number(match[10]) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 23 ||
    offsetMinute > 59
  ) {
    return false;
  }

  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return false;
  }

  return !Number.isNaN(Date.parse(value));
}

function encodeAuditCursor(payload: AuditCursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeAuditCursor(raw: string): AuditCursorPayload {
  let parsed: unknown;
  try {
    const json = Buffer.from(raw, "base64url").toString("utf8");
    parsed = JSON.parse(json);
  } catch {
    throw new AppError("validation", "Invalid pagination cursor", {
      issues: [{ path: "cursor", message: "Invalid pagination cursor" }],
    });
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("occurredAt" in parsed) ||
    !("id" in parsed) ||
    typeof parsed.occurredAt !== "string" ||
    typeof parsed.id !== "string" ||
    !POSITIVE_INT_RE.test(parsed.id)
  ) {
    throw new AppError("validation", "Invalid pagination cursor", {
      issues: [{ path: "cursor", message: "Invalid pagination cursor" }],
    });
  }

  if (BigInt(parsed.id) > MAX_PG_BIGINT) {
    throw new AppError("validation", "Invalid pagination cursor", {
      issues: [{ path: "cursor", message: "Invalid pagination cursor id" }],
    });
  }

  if (!isValidCursorTimestamp(parsed.occurredAt)) {
    throw new AppError("validation", "Invalid pagination cursor", {
      issues: [{ path: "cursor", message: "Invalid pagination cursor timestamp" }],
    });
  }

  return { occurredAt: parsed.occurredAt, id: parsed.id };
}

function parseFromFilter(from: string): Date {
  const date = ISO_DATE_ONLY_RE.test(from) ? new Date(`${from}T00:00:00.000Z`) : new Date(from);
  if (Number.isNaN(date.getTime())) {
    throw new AppError("validation", "Invalid from date filter", {
      issues: [{ path: "from", message: "Invalid date or datetime" }],
    });
  }
  return date;
}

function parseToFilter(to: string): { exclusive: boolean; date: Date } {
  if (ISO_DATE_ONLY_RE.test(to)) {
    const start = new Date(`${to}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) {
      throw new AppError("validation", "Invalid to date filter", {
        issues: [{ path: "to", message: "Invalid date or datetime" }],
      });
    }
    const nextDay = new Date(start.getTime() + 86_400_000);
    return { exclusive: true, date: nextDay };
  }
  const date = new Date(to);
  if (Number.isNaN(date.getTime())) {
    throw new AppError("validation", "Invalid to date filter", {
      issues: [{ path: "to", message: "Invalid date or datetime" }],
    });
  }
  return { exclusive: false, date };
}

export async function listAuditEvents(
  db: DopuskDatabase,
  actor: Actor | null,
  query: AuditListQuery = {},
): Promise<AuditListResponse> {
  requireAdmin(actor);

  const rawLimit = query.limit ?? DEFAULT_LIST_LIMIT;
  const limit = Math.min(Math.max(1, rawLimit), MAX_LIST_LIMIT);
  const cursor = query.cursor ? decodeAuditCursor(query.cursor) : undefined;

  let builder = db
    .selectFrom("audit_event")
    .select([
      "id",
      "occurred_at",
      sql<string>`to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
        "occurred_at_us",
      ),
      "actor_kind",
      "actor_id",
      "actor_login",
      "action",
      "object_type",
      "object_id",
      "correlation_id",
      "details",
    ]);

  if (query.from) {
    builder = builder.where("occurred_at", ">=", parseFromFilter(query.from));
  }
  if (query.to) {
    const toBound = parseToFilter(query.to);
    builder = toBound.exclusive
      ? builder.where("occurred_at", "<", toBound.date)
      : builder.where("occurred_at", "<=", toBound.date);
  }
  if (query.actor) {
    const actorFilter = assertNoNulByte(query.actor, "actor").trim();
    if (POSITIVE_INT_RE.test(actorFilter) && BigInt(actorFilter) <= MAX_PG_BIGINT) {
      builder = builder.where((eb) =>
        eb.or([
          eb(
            sql`lower(${sql.ref("actor_login")} collate "und-x-icu")`,
            "=",
            sql`lower(${actorFilter}::text collate "und-x-icu")`,
          ),
          eb("actor_id", "=", actorFilter),
        ]),
      );
    } else {
      builder = builder.where(
        sql`lower(${sql.ref("actor_login")} collate "und-x-icu")`,
        "=",
        sql`lower(${actorFilter}::text collate "und-x-icu")`,
      );
    }
  }
  if (query.actorKind) {
    builder = builder.where("actor_kind", "=", query.actorKind);
  }
  if (query.action) {
    builder = builder.where("action", "=", assertNoNulByte(query.action, "action"));
  }
  if (query.objectType) {
    builder = builder.where("object_type", "=", assertNoNulByte(query.objectType, "objectType"));
  }
  if (query.objectId !== undefined) {
    if (!Number.isSafeInteger(query.objectId) || query.objectId <= 0) {
      throw new AppError("validation", "Invalid objectId filter", {
        issues: [{ path: "objectId", message: "Expected a positive integer" }],
      });
    }
    builder = builder.where("object_id", "=", String(query.objectId));
  }
  if (query.correlationId) {
    builder = builder.where(
      "correlation_id",
      "=",
      assertNoNulByte(query.correlationId, "correlationId").toLowerCase(),
    );
  }
  if (cursor) {
    builder = builder.where(
      sql<boolean>`(occurred_at, id) < (${cursor.occurredAt}::timestamptz, ${cursor.id}::bigint)`,
    );
  }

  const rows = await builder
    .orderBy("occurred_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1)
    .execute();

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const items: AuditEvent[] = pageRows.map((row) => ({
    id: Number(row.id),
    occurredAt:
      row.occurred_at instanceof Date
        ? row.occurred_at.toISOString()
        : new Date(row.occurred_at).toISOString(),
    actorKind: row.actor_kind as ActorKind,
    ...(row.actor_id !== null ? { actorId: Number(row.actor_id) } : {}),
    actorLogin: row.actor_login,
    action: auditActionSchema.parse(row.action),
    objectType: auditObjectTypeSchema.parse(row.object_type),
    ...(row.object_id !== null ? { objectId: Number(row.object_id) } : {}),
    ...(row.correlation_id !== null ? { correlationId: row.correlation_id } : {}),
    details:
      typeof row.details === "object" && row.details !== null && !Array.isArray(row.details)
        ? (row.details as Record<string, unknown>)
        : {},
  }));

  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow
      ? encodeAuditCursor({ occurredAt: lastRow.occurred_at_us, id: String(lastRow.id) })
      : null;

  return { items, nextCursor };
}
