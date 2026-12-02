import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { DopuskDatabase } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { type Actor, type AppError, createRequest, updateAdminSettings } from "../../src/index";

type UserActor = Extract<Actor, { kind: "user" }>;
interface Visibility {
  accessVisibility: "all" | "owners_admins" | "admins";
  requestVisibility: "all" | "participants";
}

// What the holder has on one access: an open grant or a pending request item.
interface Seeded {
  entitlementId: number;
  reason: "open_grant_exists" | "already_requested";
  ref: { grantId: number } | { pendingItemId: number };
  remove: () => Promise<void>;
}

type Kind = "grant" | "pending";
type Slot = "known" | "probe";

// The caller already knows of a conflict on `known` (a request that must be refused either
// way); the `hidden` state is what the settings keep from a stranger.
interface Case {
  name: string;
  hiding: readonly [Visibility, ...Visibility[]];
  items: readonly Slot[];
  visible: Kind;
  hidden: { kind: Kind; on: Slot };
  conflictsWithHidden: (visible: Seeded, hidden: Seeded) => Seeded[];
}

const OPEN: Visibility = { accessVisibility: "all", requestVisibility: "all" };
const HIDING_GRANTS: Case["hiding"] = [
  { accessVisibility: "owners_admins", requestVisibility: "all" },
  { accessVisibility: "admins", requestVisibility: "all" },
];
const HIDING_REQUESTS: Case["hiding"] = [
  { accessVisibility: "all", requestVisibility: "participants" },
];

const CASES: readonly Case[] = [
  {
    name: "a grant on a single item",
    hiding: HIDING_GRANTS,
    items: ["known"],
    visible: "pending",
    hidden: { kind: "grant", on: "known" },
    conflictsWithHidden: (_visible, hidden) => [hidden],
  },
  {
    name: "a grant on one item of several",
    hiding: HIDING_GRANTS,
    items: ["known", "probe"],
    visible: "pending",
    hidden: { kind: "grant", on: "probe" },
    conflictsWithHidden: (visible, hidden) => [visible, hidden],
  },
  {
    name: "a pending request on a single item",
    hiding: HIDING_REQUESTS,
    items: ["known"],
    visible: "grant",
    hidden: { kind: "pending", on: "known" },
    conflictsWithHidden: (visible) => [visible],
  },
  {
    name: "a pending request on one item of several",
    hiding: HIDING_REQUESTS,
    items: ["known", "probe"],
    visible: "grant",
    hidden: { kind: "pending", on: "probe" },
    conflictsWithHidden: (visible, hidden) => [visible, hidden],
  },
];

const notify = async () => {};

describe("request conflicts do not reveal other people's grants and requests", () => {
  let testDb: TestDatabase;
  let db: DopuskDatabase;
  const clock = new ManualClock("2026-07-10T10:00:00.000Z");

  let admin: UserActor;
  let owner: UserActor;
  let stranger: UserActor;
  let holder: UserActor;
  let author: UserActor;
  const entitlementOf: Record<Slot, number> = { known: 0, probe: 0 };
  let revision = 1;

  async function seedUser(login: string, role: "admin" | "user"): Promise<UserActor> {
    const person = await db
      .insertInto("person")
      .values({
        login,
        full_name: login,
        email: `${login}@example.com`,
        kind: "employee",
        status: "active",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return {
      kind: "user",
      userId: `u-${login}`,
      personId: Number(person.id),
      login,
      role,
      locale: "en",
    };
  }

  async function configure(settings: Visibility): Promise<void> {
    const updated = await updateAdminSettings(db, admin, { settings, revision }, { clock });
    revision = updated.revision;
  }

  async function seed(kind: Kind, slot: Slot): Promise<Seeded> {
    const entitlementId = entitlementOf[slot];
    if (kind === "grant") {
      const grant = await db
        .insertInto("access_grant")
        .values({
          person_id: String(holder.personId),
          entitlement_id: String(entitlementId),
          origin: "import",
          status: "active",
          valid_from: clock.now(),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return {
        entitlementId,
        reason: "open_grant_exists",
        ref: { grantId: Number(grant.id) },
        remove: async () => {
          await db.deleteFrom("access_grant").where("id", "=", grant.id).execute();
        },
      };
    }
    const request = await db
      .insertInto("request")
      .values({
        kind: "access",
        author_id: String(author.personId),
        beneficiary_id: String(holder.personId),
        justification: "Earlier request",
        created_at: clock.now(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const item = await db
      .insertInto("request_item")
      .values({
        request_id: request.id,
        entitlement_id: String(entitlementId),
        kind: "grant",
        status: "pending",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return {
      entitlementId,
      reason: "already_requested",
      ref: { pendingItemId: Number(item.id) },
      remove: async () => {
        await db.deleteFrom("request").where("id", "=", request.id).execute();
      },
    };
  }

  async function refusal(caller: UserActor, items: readonly Slot[]): Promise<AppError> {
    return createRequest(
      db,
      caller,
      {
        beneficiaryId: holder.personId,
        justification: "Needed for the project",
        items: items.map((slot) => ({ entitlementId: entitlementOf[slot], perpetual: true })),
      },
      { clock, notify },
    ).then(
      () => {
        throw new Error("Expected the request to be refused");
      },
      (caught: unknown) => caught as AppError,
    );
  }

  // The refusal for the same input, first without and then with the hidden state.
  async function withAndWithout(
    testCase: Case,
    ask: () => Promise<AppError>,
  ): Promise<{ without: AppError; with: AppError; hidden: Seeded }> {
    const without = await ask();
    const hidden = await seed(testCase.hidden.kind, testCase.hidden.on);
    try {
      return { without, with: await ask(), hidden };
    } finally {
      await hidden.remove();
    }
  }

  function wire(error: AppError): string {
    return JSON.stringify({ code: error.code, message: error.message, details: error.details });
  }

  function usefulDetails(items: readonly Slot[], conflicts: readonly Seeded[]) {
    const indexOf = (conflict: Seeded) =>
      items.findIndex((slot) => entitlementOf[slot] === conflict.entitlementId);
    return {
      reason: conflicts[0]?.reason,
      issues: conflicts.map((conflict) => ({
        path: `items.${indexOf(conflict)}.entitlementId`,
        message: conflict.reason,
      })),
      items: conflicts.map((conflict) => ({
        index: indexOf(conflict),
        entitlementId: conflict.entitlementId,
        ...conflict.ref,
      })),
    };
  }

  beforeAll(async () => {
    testDb = await createTestDatabase();
    db = testDb.appDb;

    const system = await db
      .insertInto("target_system")
      .values({ code: "keycloak", name: "Keycloak", connector_type: "keycloak", mark: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();

    admin = await seedUser("cv.admin", "admin");
    owner = await seedUser("cv.owner", "user");
    stranger = await seedUser("cv.stranger", "user");
    holder = await seedUser("cv.holder", "user");
    author = await seedUser("cv.author", "user");

    for (const slot of ["known", "probe"] as const) {
      const entitlement = await db
        .insertInto("entitlement")
        .values({
          system_id: system.id,
          code: slot,
          name: slot,
          external_ref: JSON.stringify({ object: `/${slot}` }),
          approval_class: "standard",
          is_requestable: true,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      entitlementOf[slot] = Number(entitlement.id);
      // Under "owners_admins" an owner sees who holds this access, yet not the rest of the holder's.
      await db
        .insertInto("entitlement_owner")
        .values({ entitlement_id: entitlement.id, person_id: String(owner.personId) })
        .execute();
    }
  }, 120_000);

  afterAll(async () => {
    await testDb?.stop();
  }, 60_000);

  for (const testCase of CASES) {
    it(`gives the same refusal with and without ${testCase.name} to a caller who may not see the recipient's state`, async () => {
      const observed: Record<string, { without: string; with: string }> = {};
      const expected: Record<string, { without: string; with: string }> = {};
      const visible = await seed(testCase.visible, "known");
      try {
        for (const settings of testCase.hiding) {
          await configure(settings);
          for (const caller of [stranger, owner, author]) {
            const answers = await withAndWithout(testCase, () => refusal(caller, testCase.items));
            const key = `${settings.accessVisibility}/${settings.requestVisibility} ${caller.login}`;
            observed[key] = { without: wire(answers.without), with: wire(answers.with) };
            // Participants-only visibility refuses any request for another person up front,
            // before the conflicts are looked at.
            const closed = settings.requestVisibility === "participants";
            expected[key] = {
              without: observed[key].with,
              with: JSON.stringify({
                code: closed ? "forbidden" : "conflict",
                message: answers.with.message,
                details: { reason: closed ? "request_for_others_closed" : "request_unavailable" },
              }),
            };
          }
        }
      } finally {
        await visible.remove();
      }

      expect(observed).toEqual(expected);
    });

    it(`names every conflict, ${testCase.name} included, to a caller who may see everything about the recipient`, async () => {
      const observed: Record<string, unknown> = {};
      const expected: Record<string, unknown> = {};
      const visible = await seed(testCase.visible, "known");
      try {
        const [hiding] = testCase.hiding;
        const permitted: [Visibility, UserActor][] = [
          [hiding, admin],
          [hiding, holder],
          [OPEN, stranger],
        ];
        for (const [settings, caller] of permitted) {
          await configure(settings);
          const answers = await withAndWithout(testCase, () => refusal(caller, testCase.items));
          const key = `${settings.accessVisibility}/${settings.requestVisibility} ${caller.login}`;
          observed[key] = {
            without: { code: answers.without.code, details: answers.without.details },
            with: { code: answers.with.code, details: answers.with.details },
          };
          expected[key] = {
            without: { code: "conflict", details: usefulDetails(testCase.items, [visible]) },
            with: {
              code: "conflict",
              details: usefulDetails(
                testCase.items,
                testCase.conflictsWithHidden(visible, answers.hidden),
              ),
            },
          };
        }
      } finally {
        await visible.remove();
      }

      expect(observed).toEqual(expected);
    });
  }
});
