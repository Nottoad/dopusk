import type { AppConfig } from "@dopusk/config";
import { sendExpiryReminders, type WorkerScheduleRegistration } from "@dopusk/core";
import { createNotifier } from "@dopusk/notify";
import type { PgBoss } from "pg-boss";

export const REMINDERS_SCHEDULE = "grants.remind";
export const REMINDERS_CRON = "0 6 * * *";

export interface RemindersScheduleDeps {
  config: AppConfig;
  boss: PgBoss;
}

export function createRemindersSchedule(deps: RemindersScheduleDeps): WorkerScheduleRegistration {
  const notifier = createNotifier({
    boss: deps.boss,
    config: deps.config,
    outboxConfig: deps.config.outbox,
  });
  return {
    name: REMINDERS_SCHEDULE,
    cron: REMINDERS_CRON,
    handler: async (ctx) => {
      await sendExpiryReminders(ctx.db, {
        clock: ctx.clock,
        notify: (trx, event) => notifier.notify(trx, event),
      });
    },
  };
}
