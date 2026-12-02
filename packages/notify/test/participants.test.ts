import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createApiBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, type TestDatabase } from "@dopusk/testing";
import type { PgBoss } from "pg-boss";
import { createNotifier, type NotifyEventInput } from "../src/index";
import { makeConfig, personFactory } from "./participants-fixture";

// Rows are only written here; nothing connects to SMTP.
const SMTP_PORT = 2525;

describe("@dopusk/notify email rows for request participants", () => {
  let tdb: TestDatabase;
  let apiBoss: PgBoss;

  beforeAll(async () => {
    tdb = await createTestDatabase();
    addPerson = personFactory(tdb);
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
    apiBoss = createApiBoss(tdb.appUrl);
    apiBoss.on("error", () => {});
    await apiBoss.start();
  }, 120_000);

  afterAll(async () => {
    await apiBoss?.stop();
    await tdb?.stop();
  }, 60_000);

  let addPerson: ReturnType<typeof personFactory>;

  async function notificationRows(prefix: string) {
    return tdb.ownerDb
      .selectFrom("notification")
      .select(["event", "channel", "recipient_id", "dedupe_key", "status"])
      .where("dedupe_key", "like", `${prefix}%`)
      .orderBy("dedupe_key")
      .execute();
  }

  describe("writing email rows", () => {
    const grantPayload = {
      requestId: 1,
      resource: "Grafana Editor",
      approverName: "Oleg Kuznetsov",
      decidedAt: "2026-11-27T12:40:05.000Z",
    };

    it("writes one row and one task per active person with an address and skips the rest", async () => {
      const a = await addPerson({ login: "w.a", name: "A", email: "w.a@example.com" });
      const sharing = await addPerson({
        login: "w.service",
        name: "Service",
        email: "W.A@example.com",
        kind: "service",
      });
      const noAddress = await addPerson({ login: "w.none", name: "None", email: null });
      const disabled = await addPerson({
        login: "w.off",
        name: "Off",
        email: "w.off@example.com",
        status: "disabled",
      });
      const pending = await addPerson({
        login: "w.pending",
        name: "Pending",
        email: "w.pending@example.com",
        status: "pending",
      });
      const f = await addPerson({ login: "w.f", name: "F", email: "w.f@example.com" });
      const notifier = createNotifier({
        boss: apiBoss,
        config: makeConfig({ port: SMTP_PORT, email: true, routed: true }),
      });
      const send = (
        recipients = [
          a.personId,
          sharing.personId,
          noAddress.personId,
          disabled.personId,
          pending.personId,
          f.personId,
          a.personId,
        ],
      ) =>
        tdb.appDb.transaction().execute((trx) =>
          notifier.notify(trx, {
            event: "item.approved",
            dedupeKey: "fanout:item.approved:1",
            recipients,
            payload: grantPayload,
          }),
        );

      const first = await send();
      expect(first).toMatchObject({ status: "enqueued", channel: "ops", emails: 2 });
      expect(await notificationRows("fanout:")).toEqual([
        {
          event: "item.approved",
          channel: "ops",
          recipient_id: null,
          dedupe_key: "fanout:item.approved:1",
          status: "pending",
        },
        {
          event: "item.approved",
          channel: "email",
          recipient_id: String(a.personId),
          dedupe_key: "fanout:item.approved:1:email:w.a@example.com",
          status: "pending",
        },
        {
          event: "item.approved",
          channel: "email",
          recipient_id: String(f.personId),
          dedupe_key: "fanout:item.approved:1:email:w.f@example.com",
          status: "pending",
        },
      ]);
      const notificationIds = (
        await tdb.ownerDb
          .selectFrom("notification")
          .select("id")
          .where("dedupe_key", "like", "fanout:%")
          .execute()
      ).map((row) => row.id);
      const tasks = await tdb.ownerDb
        .selectFrom("outbox_task")
        .select("notification_id")
        .where("notification_id", "in", notificationIds)
        .execute();
      expect(tasks).toHaveLength(3);

      const again = await send();
      expect(again).toMatchObject({ status: "duplicate", emails: 0 });
      // The same mailboxes listed in another order, or reached through another person, get no new row.
      expect(await send([f.personId, sharing.personId, a.personId])).toMatchObject({ emails: 0 });
      expect(await send([sharing.personId])).toMatchObject({ emails: 0 });
      expect(await notificationRows("fanout:")).toHaveLength(3);
    });

    it("writes no email rows while email is disabled and leaves the channel row alone", async () => {
      const person = await addPerson({ login: "d.a", name: "D", email: "d.a@example.com" });
      const notifier = createNotifier({
        boss: apiBoss,
        config: makeConfig({ port: SMTP_PORT, email: false, routed: true }),
      });

      const result = await tdb.appDb.transaction().execute((trx) =>
        notifier.notify(trx, {
          event: "item.approved",
          dedupeKey: "disabled:item.approved:1",
          recipientId: person.personId,
          recipients: [person.personId],
          payload: grantPayload,
        }),
      );

      expect(result).toMatchObject({ status: "enqueued", channel: "ops", emails: 0 });
      expect((await notificationRows("disabled:")).map((row) => row.channel)).toEqual(["ops"]);
    });

    it("sends an email-only event without any channel row", async () => {
      const person = await addPerson({ login: "s.a", name: "S", email: "s.a@example.com" });
      const submitted: NotifyEventInput = {
        event: "request.submitted",
        dedupeKey: "only:request.submitted:7",
        recipients: [person.personId],
        payload: {
          requestId: 7,
          resources: ["Grafana Editor"],
          beneficiaryName: "S",
          requestedAt: "2026-11-27T12:40:05.000Z",
        },
      };

      const enabled = createNotifier({
        boss: apiBoss,
        config: makeConfig({ port: SMTP_PORT, email: true, routed: true }),
      });
      const sent = await tdb.appDb.transaction().execute((trx) => enabled.notify(trx, submitted));
      expect(sent).toMatchObject({ status: "unrouted", emails: 1 });
      expect((await notificationRows("only:")).map((row) => row.channel)).toEqual(["email"]);

      const disabled = createNotifier({
        boss: apiBoss,
        config: makeConfig({ port: SMTP_PORT, email: false, routed: true }),
      });
      const skipped = await tdb.appDb
        .transaction()
        .execute((trx) => disabled.notify(trx, { ...submitted, dedupeKey: "only:disabled:7" }));
      expect(skipped).toMatchObject({ status: "unrouted", emails: 0 });
      expect(await notificationRows("only:disabled")).toHaveLength(0);
    });

    it("still writes email rows for an event that has no channel route", async () => {
      const person = await addPerson({ login: "r.a", name: "R", email: "r.a@example.com" });
      const notifier = createNotifier({
        boss: apiBoss,
        config: makeConfig({ port: SMTP_PORT, email: true, routed: false }),
      });

      const result = await tdb.appDb.transaction().execute((trx) =>
        notifier.notify(trx, {
          event: "item.approved",
          dedupeKey: "unrouted:item.approved:1",
          recipients: [person.personId],
          payload: grantPayload,
        }),
      );

      expect(result).toMatchObject({ status: "unrouted", emails: 1 });
      expect((await notificationRows("unrouted:")).map((row) => row.channel)).toEqual(["email"]);
    });
  });
});
