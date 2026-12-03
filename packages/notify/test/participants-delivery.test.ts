import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test";
import {
  createOutbox,
  createOutboxRegistry,
  createRequest,
  createWorkerRunner,
  decideRequestItemWithExtension,
  enqueueOutboxTask,
  type WorkerLogger,
} from "@dopusk/core";
import { createApiBoss, createWorkerBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import type { PgBoss } from "pg-boss";
import { createNotifier, createNotifyOutboxHandler } from "../src/index";
import { type FakeSmtp, parseMail, startFakeSmtp } from "../testing/index";
import { makeConfig, personFactory, type UserActor } from "./participants-fixture";

interface MailSummary {
  readonly to: string;
  readonly subject: string;
}

describe("@dopusk/notify email delivery to request participants", () => {
  let tdb: TestDatabase;
  let apiBoss: PgBoss;
  let smtp: FakeSmtp;
  const clock = new ManualClock("2026-11-27T12:40:05.000Z");

  beforeAll(async () => {
    tdb = await createTestDatabase();
    addPerson = personFactory(tdb);
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
    apiBoss = createApiBoss(tdb.appUrl);
    apiBoss.on("error", () => {});
    await apiBoss.start();
    smtp = await startFakeSmtp();
  }, 120_000);

  afterAll(async () => {
    await apiBoss?.stop();
    await smtp?.stop();
    await tdb?.stop();
  }, 60_000);

  afterEach(() => {
    smtp.mails.length = 0;
  });

  let addPerson: ReturnType<typeof personFactory>;

  let author: UserActor;
  let friend: UserActor;
  let owner: UserActor;
  let admin: UserActor;
  let sharingAdmin: UserActor;
  let systemId: string;
  let editorId: number;
  let viewerId: number;

  async function seedEntitlement(code: string, name: string): Promise<number> {
    const row = await tdb.ownerDb
      .insertInto("entitlement")
      .values({
        system_id: systemId,
        code,
        name,
        external_ref: JSON.stringify({ object: `/${code}` }),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await tdb.ownerDb
      .insertInto("entitlement_owner")
      .values({ entitlement_id: row.id, person_id: String(owner.personId) })
      .execute();
    return Number(row.id);
  }

  beforeAll(async () => {
    author = await addPerson({
      login: "e2e.author",
      name: "Author",
      email: "author@example.com",
      locale: "en",
    });
    friend = await addPerson({
      login: "e2e.friend",
      name: "Friend",
      email: "friend@example.com",
      locale: "ru",
    });
    owner = await addPerson({
      login: "e2e.owner",
      name: "Owner",
      email: "owner@example.com",
      locale: "en",
    });
    admin = await addPerson({
      login: "e2e.admin1",
      name: "Admin One",
      email: "admin.one@example.com",
      role: "admin",
      locale: "ru",
    });
    // An admin without an address and an admin account sharing the first admin's address.
    await addPerson({ login: "e2e.admin2", name: "Admin Two", email: null, role: "admin" });
    sharingAdmin = await addPerson({
      login: "e2e.admin3",
      name: "Admin Three",
      email: "ADMIN.ONE@example.com",
      kind: "service",
      role: "admin",
    });

    systemId = (
      await tdb.ownerDb
        .insertInto("target_system")
        .values({ code: "e2e-sys", name: "E2E System", connector_type: "keycloak", mark: 1 })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    editorId = await seedEntitlement("grafana-editor", "Grafana Editor");
    viewerId = await seedEntitlement("grafana-viewer", "Grafana Viewer");
  }, 60_000);

  function startWorker(logger?: WorkerLogger) {
    const config = makeConfig({ port: smtp.port, email: true, routed: true });
    const runner = createWorkerRunner({
      db: tdb.appDb,
      boss: createWorkerBoss(tdb.appUrl),
      clock,
      registry: createOutboxRegistry().register(
        "notify",
        createNotifyOutboxHandler({ config, logger }),
      ),
      pollingIntervalSeconds: 0.5,
    });
    return runner.start().then(() => runner);
  }

  async function delivered(): Promise<void> {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const open = await tdb.ownerDb
        .selectFrom("notification")
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .where("status", "=", "pending")
        .executeTakeFirstOrThrow();
      if (Number(open.count) === 0) return;
      if (Date.now() > deadline) throw new Error("Notifications were not delivered in time");
      await Bun.sleep(100);
    }
  }

  function summaries(): MailSummary[] {
    return smtp.mails
      .map((mail) => ({
        to: mail.recipients.join(","),
        subject: parseMail(mail.data).subject,
      }))
      .sort((x, y) => `${x.to} ${x.subject}`.localeCompare(`${y.to} ${y.subject}`));
  }

  it("emails exactly the people of each event, once, in their language", async () => {
    const config = makeConfig({ port: smtp.port, email: true, routed: true });
    const notifier = createNotifier({ boss: apiBoss, config });
    const { notify } = notifier;
    const outbox = createOutbox({ boss: apiBoss });
    const requestOptions = { clock, notify };
    let runner = await startWorker();

    try {
      // A request for another person: the author, the recipient and the approvers.
      const forFriend = await createRequest(
        tdb.appDb,
        author,
        {
          beneficiaryId: friend.personId,
          justification: "Dashboards for the project",
          items: [{ entitlementId: editorId, perpetual: true }],
        },
        requestOptions,
      );
      await delivered();
      // The admin without an address and the admin sharing an address add no mail.
      expect(summaries()).toEqual([
        { to: "<admin.one@example.com>", subject: "Заявка ждёт согласования: Grafana Editor" },
        { to: "<author@example.com>", subject: `Request submitted: #${forFriend.id}` },
        { to: "<friend@example.com>", subject: "Для Вас запрошен доступ: Grafana Editor" },
        { to: "<owner@example.com>", subject: "Request awaits approval: Grafana Editor" },
      ]);
      const submitted = parseMail(
        smtp.mails.find((mail) => mail.recipients.includes("<author@example.com>"))?.data ?? "",
      );
      expect(submitted.parts[0]?.text).toContain(
        `Open request: https://dopusk.example.com/requests/${forFriend.id}`,
      );
      smtp.mails.length = 0;

      // The decision goes to the author and the recipient, not to the other approvers.
      const approvedItem = forFriend.items[0]?.id ?? 0;
      await decideRequestItemWithExtension(
        tdb.appDb,
        owner,
        approvedItem,
        { decision: "approved" },
        { clock, outbox, notify },
        notify,
      );
      await delivered();
      expect(summaries()).toEqual([
        { to: "<author@example.com>", subject: "Item approved: Grafana Editor" },
        { to: "<friend@example.com>", subject: "Позиция согласована: Grafana Editor" },
      ]);
      smtp.mails.length = 0;

      // A request for oneself gives the author one email per event, a rejection included.
      const forSelf = await createRequest(
        tdb.appDb,
        author,
        {
          justification: "Dashboards for myself",
          items: [{ entitlementId: viewerId, perpetual: true }],
        },
        requestOptions,
      );
      await decideRequestItemWithExtension(
        tdb.appDb,
        admin,
        forSelf.items[0]?.id ?? 0,
        { decision: "rejected", comment: "Not needed for this project" },
        { clock, outbox, notify },
        notify,
      );
      await delivered();
      expect(summaries()).toEqual([
        { to: "<admin.one@example.com>", subject: "Заявка ждёт согласования: Grafana Viewer" },
        { to: "<author@example.com>", subject: "Item rejected: Grafana Viewer" },
        { to: "<author@example.com>", subject: `Request submitted: #${forSelf.id}` },
        { to: "<owner@example.com>", subject: "Request awaits approval: Grafana Viewer" },
      ]);
      const rejected = parseMail(
        smtp.mails.find((mail) => parseMail(mail.data).subject.startsWith("Item rejected"))?.data ??
          "",
      );
      expect(rejected.parts[0]?.text).toContain("Not needed for this project");
      smtp.mails.length = 0;

      // An owner who is the author never gets the approval mail for their own request.
      const byOwner = await createRequest(
        tdb.appDb,
        owner,
        {
          beneficiaryId: friend.personId,
          justification: "Dashboards for a colleague",
          items: [{ entitlementId: viewerId, perpetual: true }],
        },
        requestOptions,
      );
      await delivered();
      expect(summaries()).toEqual([
        { to: "<admin.one@example.com>", subject: "Заявка ждёт согласования: Grafana Viewer" },
        { to: "<friend@example.com>", subject: "Для Вас запрошен доступ: Grafana Viewer" },
        { to: "<owner@example.com>", subject: `Request submitted: #${byOwner.id}` },
      ]);
      smtp.mails.length = 0;

      // A worker restart and a repeated event send nothing twice.
      await runner.stop();
      runner = await startWorker();
      const resend = await tdb.appDb.transaction().execute((trx) =>
        notifier.notify(trx, {
          event: "item.approved",
          dedupeKey: `item.approved:${approvedItem}`,
          recipients: [author.personId, friend.personId],
          payload: {
            requestId: forFriend.id,
            resource: "Grafana Editor",
            approverName: "Owner",
            decidedAt: "2026-11-27T12:40:05.000Z",
          },
        }),
      );
      expect(resend).toMatchObject({ emails: 0 });
      const sentRows = await tdb.ownerDb
        .selectFrom("notification")
        .select("id")
        .where("channel", "=", "email")
        .execute();
      await tdb.appDb.transaction().execute(async (trx) => {
        for (const row of sentRows) {
          await enqueueOutboxTask(trx, apiBoss, {
            operation: "notify",
            notificationId: row.id,
          });
        }
      });
      await Bun.sleep(1_500);
      await delivered();
      expect(smtp.mails).toHaveLength(0);
    } finally {
      await runner.stop();
    }
  }, 120_000);

  it("sends one email to a shared mailbox however a repeat lists its people", async () => {
    const notifier = createNotifier({
      boss: apiBoss,
      config: makeConfig({ port: smtp.port, email: true, routed: true }),
    });
    const request = await tdb.ownerDb
      .insertInto("request")
      .values({
        author_id: String(author.personId),
        beneficiary_id: String(friend.personId),
        justification: "Dashboards for the project",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const send = (recipients: readonly number[]) =>
      tdb.appDb.transaction().execute((trx) =>
        notifier.notify(trx, {
          event: "item.approved",
          dedupeKey: `shared-mailbox:${request.id}`,
          recipients,
          payload: {
            requestId: request.id,
            resource: "Grafana Editor",
            approverName: "Owner",
            decidedAt: "2026-11-27T12:40:05.000Z",
          },
        }),
      );

    expect(await send([admin.personId, sharingAdmin.personId])).toMatchObject({ emails: 1 });
    expect(await send([sharingAdmin.personId, admin.personId])).toMatchObject({ emails: 0 });
    expect(await send([sharingAdmin.personId])).toMatchObject({ emails: 0 });

    const runner = await startWorker();
    try {
      await delivered();
    } finally {
      await runner.stop();
    }
    expect(smtp.mails.map((mail) => mail.recipients)).toEqual([["<admin.one@example.com>"]]);
  }, 120_000);

  it("sends nothing to a person who no longer sees the request when the email goes out", async () => {
    const { notify } = createNotifier({
      boss: apiBoss,
      config: makeConfig({ port: smtp.port, email: true, routed: true }),
    });
    const demotedAdmin = await addPerson({
      login: "e2e.admin4",
      name: "Admin Four",
      email: "admin.four@example.com",
      role: "admin",
    });
    // Only an admin may request for another person while visibility is participants.
    const adminAuthor = await addPerson({
      login: "e2e.admin5",
      name: "Admin Five",
      email: "admin.five@example.com",
      role: "admin",
    });
    const resourceId = await seedEntitlement("grafana-admin", "Grafana Admin");
    await tdb.ownerDb
      .insertInto("setting")
      .values({ key: "requestVisibility", value: JSON.stringify("participants") })
      .execute();
    const logs: unknown[] = [];
    const logger: WorkerLogger = {
      info: (message, details) => logs.push({ message, details }),
      error: (message, details) => logs.push({ message, details }),
    };

    try {
      // No worker yet: the emails wait in the queue while the owner and the admin lose their rights.
      const request = await createRequest(
        tdb.appDb,
        adminAuthor,
        {
          beneficiaryId: friend.personId,
          justification: "Dashboards for the project",
          items: [{ entitlementId: resourceId, perpetual: true }],
        },
        { clock, notify },
      );
      const queued = await tdb.ownerDb
        .selectFrom("notification")
        .select(["id", "recipient_id"])
        .where("channel", "=", "email")
        .where("status", "=", "pending")
        .where("recipient_id", "in", [String(owner.personId), String(demotedAdmin.personId)])
        .execute();
      expect(queued).toHaveLength(2);
      await tdb.ownerDb
        .deleteFrom("entitlement_owner")
        .where("entitlement_id", "=", String(resourceId))
        .execute();
      await tdb.ownerDb
        .updateTable("auth_user")
        .set({ role: "user" })
        .where("person_id", "=", String(demotedAdmin.personId))
        .execute();

      const runner = await startWorker(logger);
      try {
        await delivered();
      } finally {
        await runner.stop();
      }

      expect(summaries()).toEqual([
        { to: "<admin.five@example.com>", subject: `Request submitted: #${request.id}` },
        { to: "<admin.one@example.com>", subject: "Заявка ждёт согласования: Grafana Admin" },
        { to: "<friend@example.com>", subject: "Для Вас запрошен доступ: Grafana Admin" },
      ]);
      const skipped = await tdb.ownerDb
        .selectFrom("notification")
        .innerJoin("outbox_task", "outbox_task.notification_id", "notification.id")
        .select(["notification.status", "outbox_task.result"])
        .where(
          "notification.id",
          "in",
          queued.map((row) => row.id),
        )
        .execute();
      expect(skipped).toEqual([
        { status: "failed", result: { kind: "permanent", code: "recipient_not_entitled" } },
        { status: "failed", result: { kind: "permanent", code: "recipient_not_entitled" } },
      ]);
      expect(JSON.stringify(logs)).toContain("recipient_not_entitled");
      expect(JSON.stringify(logs)).not.toContain("Grafana Admin");
    } finally {
      await tdb.ownerDb.deleteFrom("setting").where("key", "=", "requestVisibility").execute();
    }
  }, 120_000);

  it("still emails a shared mailbox when the first person listed has lost the right to see it", async () => {
    const notifier = createNotifier({
      boss: apiBoss,
      config: makeConfig({ port: smtp.port, email: true, routed: true }),
    });
    const lost = await addPerson({
      login: "e2e.shared1",
      name: "Shared One",
      email: "shared.box@example.com",
      role: "admin",
    });
    const kept = await addPerson({
      login: "e2e.shared2",
      name: "Shared Two",
      email: "Shared.Box@example.com",
      kind: "service",
      role: "admin",
    });
    const request = await tdb.ownerDb
      .insertInto("request")
      .values({
        author_id: String(author.personId),
        beneficiary_id: String(friend.personId),
        justification: "Dashboards for the project",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const send = (dedupeKey: string, recipients: readonly number[]) =>
      tdb.appDb.transaction().execute((trx) =>
        notifier.notify(trx, {
          event: "item.approved",
          dedupeKey,
          recipients,
          payload: {
            requestId: request.id,
            resource: "Grafana Editor",
            approverName: "Owner",
            decidedAt: "2026-11-27T12:40:05.000Z",
          },
        }),
      );
    await tdb.ownerDb
      .insertInto("setting")
      .values({ key: "requestVisibility", value: JSON.stringify("participants") })
      .execute();

    try {
      // Both orders of the same pair; the emails wait while one of them stops being an admin.
      expect(
        await send(`shared-lost-first:${request.id}`, [lost.personId, kept.personId]),
      ).toMatchObject({ emails: 1 });
      expect(
        await send(`shared-kept-first:${request.id}`, [kept.personId, lost.personId]),
      ).toMatchObject({ emails: 1 });
      await tdb.ownerDb
        .updateTable("auth_user")
        .set({ role: "user" })
        .where("person_id", "=", String(lost.personId))
        .execute();

      const runner = await startWorker();
      try {
        await delivered();
      } finally {
        await runner.stop();
      }

      // Sent once per event, addressed as the person who may still see the request.
      expect(smtp.mails.map((mail) => mail.recipients)).toEqual([
        ["<Shared.Box@example.com>"],
        ["<Shared.Box@example.com>"],
      ]);
      const rows = await tdb.ownerDb
        .selectFrom("notification")
        .select("status")
        .where("channel", "=", "email")
        .where("dedupe_key", "like", `shared-%:${request.id}:email:%`)
        .execute();
      expect(rows).toEqual([{ status: "sent" }, { status: "sent" }]);
    } finally {
      await tdb.ownerDb.deleteFrom("setting").where("key", "=", "requestVisibility").execute();
      await tdb.ownerDb
        .updateTable("auth_user")
        .set({ role: "user" })
        .where("person_id", "in", [String(lost.personId), String(kept.personId)])
        .execute();
    }
  }, 120_000);
});
