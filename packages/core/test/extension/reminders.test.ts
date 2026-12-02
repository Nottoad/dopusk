import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { type ExtensionNotifier, sendExpiryReminders } from "../../src/index";

type ExtensionNotifierEvent = Parameters<ExtensionNotifier>[1];

const DAY_MS = 86_400_000;

describe("core self-healing expiry reminders", () => {
  let tdb: TestDatabase;
  const clock = new ManualClock("2026-09-10T06:00:00.000Z");

  let systemId: string;
  let holderId: string;

  beforeAll(async () => {
    tdb = await createTestDatabase();
    holderId = (
      await tdb.ownerDb
        .insertInto("person")
        .values({
          login: "core.rem.holder",
          full_name: "Reminder Holder",
          email: "core.rem.holder@example.com",
          kind: "employee",
          status: "active",
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    systemId = (
      await tdb.ownerDb
        .insertInto("target_system")
        .values({ code: "rem-sys", name: "Reminder System", connector_type: "keycloak", mark: 0 })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  }, 120_000);

  afterAll(async () => {
    await tdb?.stop();
  }, 60_000);

  async function seedGrant(code: string, expiresAt: Date) {
    const entitlementId = (
      await tdb.ownerDb
        .insertInto("entitlement")
        .values({
          system_id: systemId,
          code,
          name: code,
          external_ref: JSON.stringify({ object: `/${code}` }),
          approval_class: "standard",
          term_policy: "fixed",
          default_term_days: 30,
          max_term_days: 90,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;

    return (
      await tdb.ownerDb
        .insertInto("access_grant")
        .values({
          person_id: holderId,
          entitlement_id: entitlementId,
          origin: "import",
          status: "active",
          valid_from: new Date(clock.now().getTime() - 10 * DAY_MS),
          expires_at: expiresAt,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  }

  function makeDedupeNotify() {
    const sentKeys = new Set<string>();
    const sent: Array<Extract<ExtensionNotifierEvent, { event: "grant.expiry_reminder" }>> = [];
    const notify = async (_trx: unknown, event: ExtensionNotifierEvent) => {
      if (event.event !== "grant.expiry_reminder") return;
      if (sentKeys.has(event.dedupeKey)) {
        return { status: "duplicate", dedupeKey: event.dedupeKey, channel: "test", emails: 0 };
      }
      sentKeys.add(event.dedupeKey);
      sent.push(event);
      return { status: "enqueued", dedupeKey: event.dedupeKey, channel: "test", emails: 0 };
    };
    return { notify, sent };
  }

  it("recovers a missed threshold day using the smallest reached and not yet sent threshold", async () => {
    clock.set("2026-09-10T06:00:00.000Z");
    const expiresAt = new Date("2026-09-24T15:00:00.000Z");
    const grantId = await seedGrant("rem-skipped-day", expiresAt);
    const { notify, sent } = makeDedupeNotify();

    // Day 14: sends threshold 14.
    const day14 = await sendExpiryReminders(tdb.appDb, { clock, notify });
    expect(day14).toEqual({ scanned: 1, reminded: 1 });

    // Day 13: threshold 14 already sent, dedupeKey blocks re-sending.
    clock.set("2026-09-11T06:00:00.000Z");
    const day13 = await sendExpiryReminders(tdb.appDb, { clock, notify });
    expect(day13).toEqual({ scanned: 1, reminded: 0 });
    expect(sent).toHaveLength(1);

    // Day 7 (2026-09-17) missed due to worker downtime; runs on Day 6 (2026-09-18).
    clock.set("2026-09-18T06:00:00.000Z");
    const day6 = await sendExpiryReminders(tdb.appDb, { clock, notify });
    expect(day6).toEqual({ scanned: 1, reminded: 1 });

    // Day 5: threshold 7 already sent on Day 6.
    clock.set("2026-09-19T06:00:00.000Z");
    const day5 = await sendExpiryReminders(tdb.appDb, { clock, notify });
    expect(day5).toEqual({ scanned: 1, reminded: 0 });

    // Day 1 (2026-09-23) missed; runs on Day 0 (2026-09-24 06:00, before 15:00 expiry).
    clock.set("2026-09-24T06:00:00.000Z");
    const day0 = await sendExpiryReminders(tdb.appDb, { clock, notify });
    expect(day0).toEqual({ scanned: 1, reminded: 1 });

    expect(
      sent.map((ev) => ({
        dedupeKey: ev.dedupeKey,
        daysRemaining: ev.payload.daysRemaining,
      })),
    ).toEqual([
      {
        dedupeKey: `grant.expiry_reminder:${grantId}:14:${expiresAt.toISOString()}`,
        daysRemaining: 14,
      },
      {
        dedupeKey: `grant.expiry_reminder:${grantId}:7:${expiresAt.toISOString()}`,
        daysRemaining: 6,
      },
      {
        dedupeKey: `grant.expiry_reminder:${grantId}:1:${expiresAt.toISOString()}`,
        daysRemaining: 0,
      },
    ]);
  }, 60_000);

  it("sends only the smallest reached threshold when multiple thresholds were skipped", async () => {
    clock.set("2026-10-01T06:00:00.000Z");
    const expiresAt = new Date("2026-10-06T15:00:00.000Z"); // 5 days remaining (14 and 7 skipped)
    const grantId = await seedGrant("rem-multi-skip", expiresAt);
    const { notify, sent } = makeDedupeNotify();

    const first = await sendExpiryReminders(tdb.appDb, { clock, notify });
    expect(first).toEqual({ scanned: 1, reminded: 1 });

    // Next day (4 days left): must not fall back to sending threshold 14.
    clock.set("2026-10-02T06:00:00.000Z");
    const second = await sendExpiryReminders(tdb.appDb, { clock, notify });
    expect(second).toEqual({ scanned: 1, reminded: 0 });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.dedupeKey).toBe(
      `grant.expiry_reminder:${grantId}:7:${expiresAt.toISOString()}`,
    );
    expect(sent[0]?.payload.daysRemaining).toBe(5);
  }, 60_000);
});
