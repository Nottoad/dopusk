import type { PersonKind, PersonStatus, PersonSummary } from "@dopusk/contract";
import type { DB, DopuskDatabase, Person, Request } from "@dopusk/db";
import type { Selectable, Transaction } from "kysely";
import type { Actor } from "../actor";
import { requireAuth, type UserActor } from "../auth";
import { AppError } from "../errors";

export type RequestsDb = DopuskDatabase | Transaction<DB>;
export type RequestRow = Selectable<Request>;

export const PERSON_COLUMNS = [
  "person.id",
  "person.login",
  "person.full_name",
  "person.kind",
  "person.status",
  "person.title",
  "person.team",
] as const;

export type PersonSummaryRow = Pick<
  Selectable<Person>,
  "id" | "login" | "full_name" | "kind" | "status" | "title" | "team"
>;

export interface Caller {
  personId: number;
  isAdmin: boolean;
}

export function requireUser(actor: Actor | null): UserActor {
  const authed = requireAuth(actor);
  if (authed.kind !== "user") {
    throw new AppError("forbidden", "User session required", { reason: "session_required" });
  }
  return authed;
}

export function callerOf(actor: Actor | null): Caller {
  const user = requireUser(actor);
  return { personId: user.personId, isAdmin: user.role === "admin" };
}

export function toPersonSummary(row: PersonSummaryRow): PersonSummary {
  return {
    id: Number(row.id),
    login: row.login,
    fullName: row.full_name,
    kind: row.kind as PersonKind,
    status: row.status as PersonStatus,
    ...(row.title !== null ? { title: row.title } : {}),
    ...(row.team !== null ? { team: row.team } : {}),
  };
}

export async function loadRequestRow(db: RequestsDb, id: number): Promise<RequestRow> {
  const row = await db
    .selectFrom("request")
    .selectAll()
    .where("id", "=", String(id))
    .executeTakeFirst();
  if (!row) {
    throw new AppError("not_found", "Request not found");
  }
  return row;
}

export async function lockRequestRow(trx: Transaction<DB>, id: string): Promise<RequestRow> {
  const row = await trx
    .selectFrom("request")
    .selectAll()
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();
  if (!row) {
    throw new AppError("not_found", "Request not found");
  }
  return row;
}
