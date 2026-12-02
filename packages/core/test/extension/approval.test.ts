import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createApiBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { sql } from "kysely";
import type { PgBoss } from "pg-boss";
import {
  type Actor,
  createOutbox,
  decideRequestItemWithExtension,
  type ExtensionNotifier,
} from "../../src/index";

const DAY_MS = 86_400_000;

describe("core extension approval of an expired grant", () => {
  let tdb: TestDatabase;
  let boss: PgBoss;
  const clock = new ManualClock("2026-10-01T10:00:00.000Z");

  let systemId: string;
  let ownerActor: Extract<Actor, { kind: "user" }>;
  let holderId: string;

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
    boss = createApiBoss(tdb.appUrl);
    boss.on("error", () => {});
    await boss.start();

    const insertPerson = async (login: string, fullName: string) =>
      (
        await tdb.ownerDb
          .insertInto("person")
          .values({
            login,
            full_name: fullName,
            email: `${login}@example.com`,
            kind: "employee",
            status: "active",
          })
          .returning("id")
          .executeTakeFirstOrThrow()
      ).id;

    const ownerId = await insertPerson("core.ext.owner", "Extension Owner");
    holderId = await insertPerson("core.ext.holder", "Extension Holder");
    ownerActor = {
      kind: "user",
      userId: "u-ext-owner",
      personId: Number(ownerId),
      login: "core.ext.owner",
      role: "user",
      locale: "en",
    };
    systemId = (
      await tdb.ownerDb
        .insertInto("target_system")
        .values({ code: "ext-sys", name: "Extension System", connector_type: "keycloak", mark: 0 })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    await tdb.ownerDb
      .insertInto("auth_user")
      .values({
        id: ownerActor.userId,
        name: "Extension Owner",
        email: "core.ext.owner@example.com",
        role: "user",
        person_id: ownerId,
        locale: "en",
      })
      .execute();
  }, 120_000);

  afterAll(async () => {
    await boss?.stop().catch(() => {});
    await tdb?.stop();
  }, 60_000);

  // One entitlement per case: a person holds at most one open grant per access.
  async function seedPendingExtension(
    code: string,
    expiresAt: Date,
    approvalsRequired: 1 | 2 | null = null,
  ) {
    const entitlementId = (
      await tdb.ownerDb
        .insertInto("entitlement")
        .values({
          system_id: systemId,
          code,
          name: code,
          external_ref: JSON.stringify({ object: `/${code}` }),
          term_policy: "fixed",
          default_term_days: 30,
          max_term_days: 90,
          approvals_required: approvalsRequired,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    await tdb.ownerDb
      .insertInto("entitlement_owner")
      .values({ entitlement_id: entitlementId, person_id: String(ownerActor.personId) })
      .execute();
    const grantId = (
      await tdb.ownerDb
        .insertInto("access_grant")
        .values({
          person_id: holderId,
          entitlement_id: entitlementId,
          origin: "import",
          status: "active",
          valid_from: new Date(clock.now().getTime() - 60 * DAY_MS),
          expires_at: expiresAt,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    const requestId = (
      await tdb.ownerDb
        .insertInto("request")
        .values({
          kind: "access",
          author_id: holderId,
          beneficiary_id: holderId,
          justification: "Extension needed for the project",
          created_at: new Date(clock.now().getTime() - 2 * DAY_MS),
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    const itemId = (
      await tdb.ownerDb
        .insertInto("request_item")
        .values({
          request_id: requestId,
          entitlement_id: entitlementId,
          kind: "extension",
          grant_id: grantId,
          requested_until: new Date(clock.now().getTime() + 30 * DAY_MS),
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    return { grantId, itemId, requestId };
  }

  type ExtensionEvent = Parameters<ExtensionNotifier>[1];

  function decide(itemId: string, extensionEvents: ExtensionEvent[], actor: Actor = ownerActor) {
    return decideRequestItemWithExtension(
      tdb.appDb,
      actor,
      Number(itemId),
      { decision: "approved" },
      { clock, outbox: createOutbox({ boss }), notify: async () => {} },
      async (_trx, event) => {
        extensionEvents.push(event);
      },
    );
  }

  async function expectCancelledByGrantExpiry(
    seeded: { grantId: string; itemId: string; requestId: string },
    expiresAt: Date,
    extensionEvents: ExtensionEvent[],
  ) {
    const { grantId, itemId, requestId } = seeded;
    const [item, request, grant, approvals, tasks] = await Promise.all([
      tdb.ownerDb
        .selectFrom("request_item")
        .select(["status", "cancel_reason"])
        .where("id", "=", itemId)
        .executeTakeFirstOrThrow(),
      tdb.ownerDb
        .selectFrom("request")
        .select("status")
        .where("id", "=", requestId)
        .executeTakeFirstOrThrow(),
      tdb.ownerDb
        .selectFrom("access_grant")
        .select(["status", "expires_at"])
        .where("id", "=", grantId)
        .executeTakeFirstOrThrow(),
      tdb.ownerDb
        .selectFrom("approval")
        .select("id")
        .where("request_item_id", "=", itemId)
        .execute(),
      tdb.ownerDb.selectFrom("outbox_task").select("id").where("grant_id", "=", grantId).execute(),
    ]);
    expect(item).toEqual({ status: "cancelled", cancel_reason: "grant_revoked" });
    expect(request.status).toBe("cancelled");
    expect(grant.status).toBe("active");
    expect(grant.expires_at?.toISOString()).toBe(expiresAt.toISOString());
    expect(approvals).toHaveLength(0);
    expect(tasks).toHaveLength(0);
    expect(extensionEvents.map((event) => event.event)).toEqual([
      "extension.cancelled_grant_revoked",
    ]);
  }

  it.each([
    ["expired a day ago", -DAY_MS],
    ["expires exactly now", 0],
  ])(
    "cancels the item and keeps the expiry when the grant %s but is not revoked yet",
    async (name, offsetMs) => {
      const expiresAt = new Date(clock.now().getTime() + offsetMs);
      const seeded = await seedPendingExtension(`ext-${name.replaceAll(" ", "-")}`, expiresAt);
      const extensionEvents: ExtensionEvent[] = [];

      await expect(decide(seeded.itemId, extensionEvents)).rejects.toMatchObject({
        code: "conflict",
        details: { cancelReason: "grant_revoked", grantId: Number(seeded.grantId) },
      });

      await expectCancelledByGrantExpiry(seeded, expiresAt, extensionEvents);
    },
    60_000,
  );

  it("cancels the item on the first of two approval steps when the grant expired", async () => {
    const expiresAt = new Date(clock.now().getTime() - DAY_MS);
    const seeded = await seedPendingExtension("ext-first-of-two", expiresAt, 2);
    const extensionEvents: ExtensionEvent[] = [];

    await expect(decide(seeded.itemId, extensionEvents)).rejects.toMatchObject({
      code: "conflict",
      details: { cancelReason: "grant_revoked", grantId: Number(seeded.grantId) },
    });

    await expectCancelledByGrantExpiry(seeded, expiresAt, extensionEvents);
  }, 60_000);

  it("still refuses a non-approver on the first of two approval steps when the grant expired", async () => {
    const expiresAt = new Date(clock.now().getTime() - DAY_MS);
    const { grantId, itemId } = await seedPendingExtension("ext-non-approver", expiresAt, 2);
    const beneficiaryActor: Actor = {
      kind: "user",
      userId: "u-ext-holder",
      personId: Number(holderId),
      login: "core.ext.holder",
      role: "user",
      locale: "en",
    };
    const extensionEvents: ExtensionEvent[] = [];

    await expect(decide(itemId, extensionEvents, beneficiaryActor)).rejects.toMatchObject({
      code: "forbidden",
      details: { reason: "own_request" },
    });

    const [item, grant] = await Promise.all([
      tdb.ownerDb
        .selectFrom("request_item")
        .select(["status", "cancel_reason"])
        .where("id", "=", itemId)
        .executeTakeFirstOrThrow(),
      tdb.ownerDb
        .selectFrom("access_grant")
        .select("expires_at")
        .where("id", "=", grantId)
        .executeTakeFirstOrThrow(),
    ]);
    expect(item).toEqual({ status: "pending", cancel_reason: null });
    expect(grant.expires_at?.toISOString()).toBe(expiresAt.toISOString());
    expect(extensionEvents).toHaveLength(0);
  }, 60_000);

  it("checks the expiry against the clock after the grant lock is taken", async () => {
    const startedAt = clock.now();
    const expiresAt = new Date(startedAt.getTime() + 1_000);
    const seeded = await seedPendingExtension("ext-expires-while-waiting", expiresAt);
    const extensionEvents: ExtensionEvent[] = [];

    let releaseLock: () => void = () => {};
    const lockReleased = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    let markLockTaken: () => void = () => {};
    const lockTaken = new Promise<void>((resolve) => {
      markLockTaken = resolve;
    });
    const holder = tdb.ownerDb.transaction().execute(async (trx) => {
      await trx
        .selectFrom("access_grant")
        .select("id")
        .where("id", "=", seeded.grantId)
        .forUpdate()
        .execute();
      markLockTaken();
      await lockReleased;
    });

    try {
      await Promise.race([lockTaken, holder]);
      const outcome = decide(seeded.itemId, extensionEvents).then(
        () => null,
        (error: unknown) => error,
      );
      let waiting = false;
      for (let attempt = 0; attempt < 200 && !waiting; attempt += 1) {
        const { rows } = await sql<{ waiting: number }>`
            select count(*)::int as waiting from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock'`.execute(tdb.ownerDb);
        waiting = (rows[0]?.waiting ?? 0) > 0;
        if (!waiting) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }
      expect(waiting).toBe(true);

      clock.advanceBy(1_000);
      releaseLock();
      await holder;

      expect(await outcome).toMatchObject({
        code: "conflict",
        details: { cancelReason: "grant_revoked", grantId: Number(seeded.grantId) },
      });
      await expectCancelledByGrantExpiry(seeded, expiresAt, extensionEvents);
    } finally {
      releaseLock();
      await holder.catch(() => {});
      clock.set(startedAt);
    }
  }, 60_000);
});
