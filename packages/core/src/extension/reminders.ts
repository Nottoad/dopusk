import { systemClock } from "@dopusk/config";
import type { DopuskDatabase } from "@dopusk/db";
import { asApprovalClass } from "../catalog/service";
import type { Clock } from "../clock";
import { getSettings } from "../settings";
import type { ExtensionNotifier } from "./notifications";

export interface ReminderRunOptions {
  clock?: Clock;
  notify: ExtensionNotifier;
}

export interface ReminderRunResult {
  scanned: number;
  reminded: number;
}

const DAY_MS = 86_400_000;

// Calendar days in UTC: a run at any hour of the day sees the same number.
function daysUntil(now: Date, expiresAt: Date): number {
  const utcDay = (ms: number) => Math.floor(ms / DAY_MS) * DAY_MS;
  return (utcDay(expiresAt.getTime()) - utcDay(now.getTime())) / DAY_MS;
}

function isDuplicateOutcome(outcome: unknown): boolean {
  if (typeof outcome !== "object" || outcome === null) {
    return false;
  }
  const record = outcome as { status?: unknown; emails?: unknown };
  return record.status === "duplicate" && (record.emails === undefined || record.emails === 0);
}

// Daily job: one reminder per grant and threshold from the class settings. Perpetual
// grants are not selected; an already expired grant is revoked by the expiry job instead.
export async function sendExpiryReminders(
  db: DopuskDatabase,
  options: ReminderRunOptions,
): Promise<ReminderRunResult> {
  const now = (options.clock ?? systemClock).now();
  const settings = await getSettings(db);
  const reminderDaysOf = (approvalClass: string): readonly number[] =>
    settings.terms[asApprovalClass(approvalClass)].reminderDays;
  const maxDays = Math.max(...Object.values(settings.terms).flatMap((term) => term.reminderDays));
  if (!Number.isFinite(maxDays)) {
    return { scanned: 0, reminded: 0 };
  }

  // One extra day covers the UTC-day rounding against the exact time of `now`.
  const horizon = new Date(now.getTime() + (maxDays + 1) * DAY_MS);
  const grants = await db
    .selectFrom("access_grant")
    .innerJoin("entitlement", "entitlement.id", "access_grant.entitlement_id")
    .innerJoin("person", "person.id", "access_grant.person_id")
    .select((eb) => [
      "access_grant.id",
      "access_grant.person_id",
      "access_grant.expires_at",
      "entitlement.approval_class",
      "entitlement.name",
      eb.ref("person.full_name").as("holder_name"),
    ])
    .where("access_grant.status", "=", "active")
    .where("access_grant.expires_at", ">", now)
    .where("access_grant.expires_at", "<", horizon)
    .orderBy("access_grant.id", "asc")
    .execute();

  let reminded = 0;
  for (const grant of grants) {
    const expiresAt = grant.expires_at;
    if (expiresAt === null) {
      continue;
    }
    const days = daysUntil(now, expiresAt);
    const thresholds = [...reminderDaysOf(grant.approval_class)].sort((a, b) => a - b);
    // Ascending: use the smallest reached threshold so a skipped day still sends one reminder.
    const threshold = thresholds.find((item) => days >= 0 && days <= item);
    if (threshold === undefined) {
      continue;
    }
    const outcome = await db.transaction().execute((trx) =>
      options.notify(trx, {
        event: "grant.expiry_reminder",
        // Threshold + expiry date in the key: dedupes repeats and resets on extension.
        dedupeKey: `grant.expiry_reminder:${grant.id}:${threshold}:${expiresAt.toISOString()}`,
        recipientId: Number(grant.person_id),
        recipients: [Number(grant.person_id)],
        payload: {
          grantId: Number(grant.id),
          resource: grant.name,
          holderName: grant.holder_name,
          daysRemaining: days,
          expiresAt: expiresAt.toISOString(),
        },
      }),
    );
    if (!isDuplicateOutcome(outcome)) {
      reminded += 1;
    }
  }
  return { scanned: grants.length, reminded };
}
