import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { DopuskDatabase } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { type Actor, listCatalog, updateAdminSettings } from "../../src/index";

type UserActor = Extract<Actor, { kind: "user" }>;
type AccessVisibility = "all" | "owners_admins" | "admins";
type RequestVisibility = "all" | "participants";
type Viewer = "stranger" | "owner" | "author" | "holder" | "admin";

interface Combination {
  accessVisibility: AccessVisibility;
  requestVisibility: RequestVisibility;
  // Who sees the holder's grant marker (follows the access setting) ...
  grant: readonly Viewer[];
  // ... and who sees the holder's pending-item marker (follows the request setting).
  pending: readonly Viewer[];
}

const EVERYONE: readonly Viewer[] = ["stranger", "owner", "author", "holder", "admin"];
const PARTICIPANTS: readonly Viewer[] = ["owner", "author", "holder", "admin"];

const COMBINATIONS: readonly Combination[] = [
  { accessVisibility: "all", requestVisibility: "all", grant: EVERYONE, pending: EVERYONE },
  {
    accessVisibility: "all",
    requestVisibility: "participants",
    grant: EVERYONE,
    pending: PARTICIPANTS,
  },
  {
    accessVisibility: "owners_admins",
    requestVisibility: "all",
    grant: ["owner", "holder", "admin"],
    pending: EVERYONE,
  },
  {
    accessVisibility: "owners_admins",
    requestVisibility: "participants",
    grant: ["owner", "holder", "admin"],
    pending: PARTICIPANTS,
  },
  {
    accessVisibility: "admins",
    requestVisibility: "all",
    grant: ["holder", "admin"],
    pending: EVERYONE,
  },
  {
    accessVisibility: "admins",
    requestVisibility: "participants",
    grant: ["holder", "admin"],
    pending: PARTICIPANTS,
  },
];

interface Observed {
  mine: number | null;
  pending: number | null;
  request: number | null;
}

describe("catalog recipient markers follow the grant and request visibility settings", () => {
  let testDb: TestDatabase;
  let db: DopuskDatabase;
  const clock = new ManualClock("2026-07-10T10:00:00.000Z");
  const viewers = {} as Record<Viewer, UserActor>;
  let granted = 0;
  let requested = 0;
  let pendingItemId = 0;
  let pendingRequestId = 0;
  let grantId = 0;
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

  // What each viewer sees on the holder's two accesses, as [viewer, marker] pairs.
  async function seenBy(viewer: Viewer): Promise<Observed> {
    const page = await listCatalog(db, viewers[viewer], { for: viewers.holder.personId });
    const byId = new Map(page.items.map((item) => [item.id, item]));
    return {
      mine: byId.get(granted)?.mine?.grantId ?? null,
      pending: byId.get(requested)?.pendingItemId ?? null,
      request: byId.get(requested)?.pendingRequestId ?? null,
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

    viewers.admin = await seedUser("mv.admin", "admin");
    viewers.owner = await seedUser("mv.owner", "user");
    viewers.stranger = await seedUser("mv.stranger", "user");
    viewers.holder = await seedUser("mv.holder", "user");
    viewers.author = await seedUser("mv.author", "user");

    const entitlementIds: number[] = [];
    for (const code of ["granted", "requested"]) {
      const entitlement = await db
        .insertInto("entitlement")
        .values({
          system_id: system.id,
          code,
          name: code,
          external_ref: JSON.stringify({ object: `/${code}` }),
          approval_class: "standard",
          is_requestable: true,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await db
        .insertInto("entitlement_owner")
        .values({ entitlement_id: entitlement.id, person_id: String(viewers.owner.personId) })
        .execute();
      entitlementIds.push(Number(entitlement.id));
    }
    granted = entitlementIds[0] ?? 0;
    requested = entitlementIds[1] ?? 0;

    const grant = await db
      .insertInto("access_grant")
      .values({
        person_id: String(viewers.holder.personId),
        entitlement_id: String(granted),
        origin: "import",
        status: "active",
        valid_from: clock.now(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    grantId = Number(grant.id);

    // An earlier request without items, so the pending request and its item get different ids.
    await db
      .insertInto("request")
      .values({
        kind: "access",
        author_id: String(viewers.author.personId),
        beneficiary_id: String(viewers.author.personId),
        justification: "Unrelated request",
        created_at: clock.now(),
      })
      .execute();
    const request = await db
      .insertInto("request")
      .values({
        kind: "access",
        author_id: String(viewers.author.personId),
        beneficiary_id: String(viewers.holder.personId),
        justification: "Earlier request",
        created_at: clock.now(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const item = await db
      .insertInto("request_item")
      .values({
        request_id: request.id,
        entitlement_id: String(requested),
        kind: "grant",
        status: "pending",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    pendingItemId = Number(item.id);
    pendingRequestId = Number(request.id);
  }, 120_000);

  afterAll(async () => {
    await testDb?.stop();
  }, 60_000);

  for (const combination of COMBINATIONS) {
    const { accessVisibility, requestVisibility } = combination;
    it(`access ${accessVisibility} / requests ${requestVisibility}: each marker goes to its own audience`, async () => {
      const updated = await updateAdminSettings(
        db,
        viewers.admin,
        { settings: { accessVisibility, requestVisibility }, revision },
        { clock },
      );
      revision = updated.revision;

      const observed: Record<string, Observed> = {};
      const expected: typeof observed = {};
      for (const viewer of EVERYONE) {
        observed[viewer] = await seenBy(viewer);
        expected[viewer] = {
          mine: combination.grant.includes(viewer) ? grantId : null,
          pending: combination.pending.includes(viewer) ? pendingItemId : null,
          request: combination.pending.includes(viewer) ? pendingRequestId : null,
        };
      }
      expect(observed).toEqual(expected);
    });
  }
});
