import type { PersonDirectoryItem, UpdatePersonBody } from "@dopusk/contract";
import type { DopuskDatabase, Person } from "@dopusk/db";
import type { Selectable } from "kysely";
import type { Actor } from "../actor";
import { AUDIT_ACTION, AUDIT_OBJECT_TYPE, type AuditLogger, auditedTransaction } from "../audit";
import { requireAdmin } from "../auth";
import type { Clock } from "../clock";
import { AppError } from "../errors";
import { toPersonDirectoryItem } from "./read";

export interface UpdatePersonOptions {
  clock?: Clock;
  correlationId?: string;
  logger?: AuditLogger;
  secretValues?: readonly string[];
}

function normalizeOptionalText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function updatePerson(
  db: DopuskDatabase,
  actor: Actor | null,
  personId: number,
  body: UpdatePersonBody,
  options: UpdatePersonOptions = {},
): Promise<PersonDirectoryItem> {
  const admin = requireAdmin(actor);

  const normalizedFullName = body.fullName === undefined ? undefined : body.fullName.trim();
  if (normalizedFullName !== undefined && normalizedFullName.length === 0) {
    throw new AppError("validation", "Full name must not be empty", {
      issues: [{ path: "fullName", message: "Full name must not be empty" }],
    });
  }
  const normalizedTitle = normalizeOptionalText(body.title);
  const normalizedTeam = normalizeOptionalText(body.team);

  return auditedTransaction(
    db,
    {
      actor: admin,
      clock: options.clock,
      correlationId: options.correlationId,
      logger: options.logger,
      secretValues: options.secretValues,
    },
    async ({ trx, audit: record }) => {
      const existing = await trx
        .selectFrom("person")
        .selectAll()
        .where("id", "=", String(personId))
        .forUpdate()
        .executeTakeFirst();
      if (!existing) {
        throw new AppError("not_found", "Person not found");
      }

      const updates: Partial<Pick<Selectable<Person>, "full_name" | "title" | "team">> = {};
      if (normalizedFullName !== undefined) {
        updates.full_name = normalizedFullName;
      }
      if (normalizedTitle !== undefined) {
        updates.title = normalizedTitle;
      }
      if (normalizedTeam !== undefined) {
        updates.team = normalizedTeam;
      }

      const updated =
        Object.keys(updates).length > 0
          ? await trx
              .updateTable("person")
              .set(updates)
              .where("id", "=", existing.id)
              .returningAll()
              .executeTakeFirstOrThrow()
          : existing;

      const receipt = await record({
        action: AUDIT_ACTION.PERSON_UPDATED,
        objectType: AUDIT_OBJECT_TYPE.PERSON,
        objectId: Number(updated.id),
        details: {
          login: updated.login,
          before: {
            fullName: existing.full_name,
            title: existing.title,
            team: existing.team,
          },
          after: {
            fullName: updated.full_name,
            title: updated.title,
            team: updated.team,
          },
        },
      });

      return { result: toPersonDirectoryItem(updated, true), audit: receipt };
    },
  );
}
