import type { AppConfig } from "@dopusk/config";
import {
  type OutboxOperation,
  type OutboxOperationRegistration,
  type OutboxRegistry,
  type OutboxTaskFor,
  recalculateOffboardingStatus,
} from "@dopusk/core";
import type { JsonValue } from "@dopusk/db";
import { createNotifier } from "@dopusk/notify";
import type { PgBoss } from "pg-boss";

export interface OffboardingHandlerDeps {
  config: AppConfig;
  boss: PgBoss;
  onOffboardingDuration?: (durationSeconds: number) => void;
}

export function wrapRegistryWithOffboardingHooks(
  base: OutboxRegistry,
  deps: OffboardingHandlerDeps,
): OutboxRegistry {
  const notifier = createNotifier({
    boss: deps.boss,
    config: deps.config,
    outboxConfig: deps.config.outbox,
  });

  const recalculateOptions = (completedTaskId?: string) => ({
    ...(completedTaskId !== undefined ? { completedTaskId } : {}),
    notify: (
      trx: Parameters<typeof notifier.notify>[0],
      event: Parameters<typeof notifier.notify>[1],
    ) => notifier.notify(trx, event),
    onOffboardingDuration: deps.onOffboardingDuration,
  });

  const wrapped: OutboxRegistry = {
    register<Op extends OutboxOperation>(
      operation: Op,
      registration: OutboxOperationRegistration<Op>,
    ): OutboxRegistry {
      if (operation === "disable_account") {
        const reg = registration as OutboxOperationRegistration<"disable_account">;
        const hooked: OutboxOperationRegistration<"disable_account"> = {
          execute: async (
            task: OutboxTaskFor<"disable_account">,
            ctx,
          ): Promise<JsonValue | undefined> => {
            const result = (await reg.execute(task, ctx)) as JsonValue | undefined;
            await ctx.db
              .transaction()
              .execute((trx) =>
                recalculateOffboardingStatus(
                  trx,
                  task.personId,
                  ctx.clock.now(),
                  recalculateOptions(task.id),
                ),
              );
            return result;
          },
          onFailure: async (trx, task: OutboxTaskFor<"disable_account">, error, ctx) => {
            await reg.onFailure?.(trx, task, error, ctx);
            await recalculateOffboardingStatus(
              trx,
              task.personId,
              ctx.clock.now(),
              recalculateOptions(),
            );
          },
        };
        base.register(operation, hooked as OutboxOperationRegistration<Op>);
        return wrapped;
      }

      if (operation === "sync_grant") {
        const reg = registration as OutboxOperationRegistration<"sync_grant">;
        const hooked: OutboxOperationRegistration<"sync_grant"> = {
          execute: async (
            task: OutboxTaskFor<"sync_grant">,
            ctx,
          ): Promise<JsonValue | undefined> => {
            const result = (await reg.execute(task, ctx)) as JsonValue | undefined;
            await ctx.db.transaction().execute(async (trx) => {
              const grant = await trx
                .selectFrom("access_grant")
                .select(["person_id", "status"])
                .where("id", "=", task.grantId)
                .executeTakeFirst();
              if (grant && grant.status === "revoked") {
                await recalculateOffboardingStatus(
                  trx,
                  grant.person_id,
                  ctx.clock.now(),
                  recalculateOptions(),
                );
              }
            });
            return result;
          },
          onFailure: async (trx, task: OutboxTaskFor<"sync_grant">, error, ctx) => {
            await reg.onFailure?.(trx, task, error, ctx);
            const grant = await trx
              .selectFrom("access_grant")
              .select(["person_id", "status"])
              .where("id", "=", task.grantId)
              .executeTakeFirst();
            if (grant && grant.status === "revoking") {
              await recalculateOffboardingStatus(
                trx,
                grant.person_id,
                ctx.clock.now(),
                recalculateOptions(),
              );
            }
          },
        };
        base.register(operation, hooked as OutboxOperationRegistration<Op>);
        return wrapped;
      }

      base.register(operation, registration);
      return wrapped;
    },
    has: (operation) => base.has(operation),
    operations: () => base.operations(),
    getInternal: (operation) => base.getInternal(operation),
  };

  return wrapped;
}
