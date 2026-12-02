import type { AppConfig } from "@dopusk/config";
import type { TaskAccepted } from "@dopusk/contract";
import type { DopuskDatabase } from "@dopusk/db";
import type { Actor } from "../actor";
import { AUDIT_ACTION, AUDIT_OBJECT_TYPE, type AuditLogger, auditedTransaction } from "../audit";
import { requireAdmin } from "../auth";
import type { Clock } from "../clock";
import { AppError } from "../errors";
import type { OutboxService } from "../outbox";

export interface ResendInviteOptions {
  config: AppConfig;
  outbox: OutboxService;
  clock?: Clock;
  correlationId?: string;
  logger?: AuditLogger;
  secretValues?: readonly string[];
}

export async function resendInvite(
  db: DopuskDatabase,
  actor: Actor | null,
  personId: number,
  options: ResendInviteOptions,
): Promise<TaskAccepted> {
  const admin = requireAdmin(actor);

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
      const person = await trx
        .selectFrom("person")
        .select(["id", "status"])
        .where("id", "=", String(personId))
        .forUpdate()
        .executeTakeFirst();
      if (!person) {
        throw new AppError("not_found", "Person not found");
      }
      if (person.status === "disabled") {
        throw new AppError("conflict", "Person is disabled", { reason: "person_disabled" });
      }

      const identitySystem = await trx
        .selectFrom("target_system")
        .select(["id", "code"])
        .where("code", "=", options.config.auth.identitySystem)
        .executeTakeFirst();
      if (!identitySystem) {
        throw new AppError("internal", "Identity system is not synced to target_system");
      }

      const account = await trx
        .selectFrom("external_account")
        .select(["external_id"])
        .where("system_id", "=", identitySystem.id)
        .where("person_id", "=", person.id)
        .where("disabled_at", "is", null)
        .executeTakeFirst();
      if (!account) {
        throw new AppError("conflict", "Person has no account in the identity system", {
          reason: "account_missing",
        });
      }

      const task = await options.outbox.enqueue(trx, {
        operation: "ensure_account",
        personId: person.id,
        systemId: identitySystem.id,
        inviteOnly: true,
        payload: { resendEmail: true },
        requestedBy: admin.personId,
      });

      const receipt = await record({
        action: AUDIT_ACTION.CONNECTOR_SERVICE_ACCOUNT_OP,
        objectType: AUDIT_OBJECT_TYPE.PERSON,
        objectId: Number(person.id),
        details: {
          operation: "resend_invite",
          systemCode: identitySystem.code,
          personId: Number(person.id),
          externalId: account.external_id,
          taskId: Number(task.id),
        },
      });

      return { result: { taskId: Number(task.id) }, audit: receipt };
    },
  );
}
