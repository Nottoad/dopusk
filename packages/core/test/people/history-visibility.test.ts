import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { DopuskDatabase } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { type Actor, getPersonCard, updateAdminSettings } from "../../src/index";

type UserActor = Extract<Actor, { kind: "user" }>;

describe("the request history on a person card follows the request visibility setting", () => {
  let testDb: TestDatabase;
  let db: DopuskDatabase;
  const clock = new ManualClock("2026-07-10T10:00:00.000Z");

  let admin: UserActor;
  let holder: UserActor;
  let author: UserActor;
  let owner: UserActor;
  let stranger: UserActor;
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

  async function setRequestVisibility(requestVisibility: "all" | "participants"): Promise<void> {
    const updated = await updateAdminSettings(
      db,
      admin,
      { settings: { accessVisibility: "all", requestVisibility }, revision },
      { clock },
    );
    revision = updated.revision;
  }

  // One line per history entry: its kind and the request it belongs to ("-" when it has none).
  async function historyOf(caller: UserActor) {
    const card = await getPersonCard(db, caller, holder.personId, { clock });
    return {
      visible: card.historyVisible,
      entries: card.history.map((entry) => `${entry.kind}:${entry.requestId ?? "-"}`).sort(),
    };
  }

  const ids = { own: 0, byAuthor: 0 };

  function wholeHistory(): string[] {
    const { byAuthor, own } = ids;
    return [
      `request:${byAuthor}`,
      `request:${byAuthor}`,
      `request:${own}`,
      `request:${own}`,
      `grant:${byAuthor}`,
      `grant:${byAuthor}`,
      `grant:${own}`,
      `grant:${own}`,
      "grant:-",
      "grant:-",
      "revocation:-",
      "revocation:-",
      "revocation:-",
    ].sort();
  }

  beforeAll(async () => {
    testDb = await createTestDatabase();
    db = testDb.appDb;

    admin = await seedUser("hv.admin", "admin");
    holder = await seedUser("hv.holder", "user");
    author = await seedUser("hv.author", "user");
    owner = await seedUser("hv.owner", "user");
    stranger = await seedUser("hv.stranger", "user");

    const system = await db
      .insertInto("target_system")
      .values({ code: "keycloak", name: "Keycloak", connector_type: "keycloak", mark: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();

    const entitlement: Record<string, string> = {};
    for (const code of [
      "shared",
      "revoked",
      "own",
      "own_revoked",
      "imported",
      "imported_revoked",
    ]) {
      const row = await db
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
      entitlement[code] = row.id;
    }
    // The owner of `shared` decides its standard items, so they take part in the request for it.
    await db
      .insertInto("entitlement_owner")
      .values({ entitlement_id: entitlement.shared as string, person_id: String(owner.personId) })
      .execute();

    const byAuthor = await db
      .insertInto("request")
      .values({
        kind: "access",
        author_id: String(author.personId),
        beneficiary_id: String(holder.personId),
        justification: "For the project",
        status: "completed",
        created_at: clock.now(),
        closed_at: clock.now(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    ids.byAuthor = Number(byAuthor.id);

    const own = await db
      .insertInto("request")
      .values({
        kind: "access",
        author_id: String(holder.personId),
        beneficiary_id: String(holder.personId),
        justification: "For myself",
        status: "completed",
        created_at: clock.now(),
        closed_at: clock.now(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    ids.own = Number(own.id);

    const itemOf = async (requestId: string, code: string) =>
      db
        .insertInto("request_item")
        .values({
          request_id: requestId,
          entitlement_id: entitlement[code] as string,
          status: "provisioned",
        })
        .returning("id")
        .executeTakeFirstOrThrow();
    const sharedItem = await itemOf(byAuthor.id, "shared");
    const revokedItem = await itemOf(byAuthor.id, "revoked");
    // Authored by the holder, and no owner decides its entitlements: others cannot read this request.
    const ownItem = await itemOf(own.id, "own");
    const ownRevokedItem = await itemOf(own.id, "own_revoked");

    const grant = (values: {
      code: string;
      origin: "request" | "import";
      itemId?: string;
      revoked?: boolean;
    }) =>
      db
        .insertInto("access_grant")
        .values({
          person_id: String(holder.personId),
          entitlement_id: entitlement[values.code] as string,
          origin: values.origin,
          ...(values.itemId !== undefined ? { request_item_id: values.itemId } : {}),
          status: values.revoked ? "revoked" : "active",
          valid_from: clock.now(),
          ...(values.revoked ? { revoked_at: clock.now(), revoke_reason: "manual" as const } : {}),
        })
        .execute();
    await grant({ code: "shared", origin: "request", itemId: sharedItem.id });
    await grant({ code: "revoked", origin: "request", itemId: revokedItem.id, revoked: true });
    await grant({ code: "own", origin: "request", itemId: ownItem.id });
    await grant({
      code: "own_revoked",
      origin: "request",
      itemId: ownRevokedItem.id,
      revoked: true,
    });
    await grant({ code: "imported", origin: "import" });
    await grant({ code: "imported_revoked", origin: "import", revoked: true });
  }, 60_000);

  afterAll(async () => {
    await testDb?.stop();
  }, 60_000);

  it("shows a participant the requests they take part in and the grants those requests made", async () => {
    await setRequestVisibility("participants");
    const { byAuthor } = ids;
    const theirs = {
      visible: true,
      entries: [
        `request:${byAuthor}`,
        `request:${byAuthor}`,
        `grant:${byAuthor}`,
        `grant:${byAuthor}`,
        "revocation:-",
      ].sort(),
    };

    // The author of the request, and the owner who decides its item, are both participants.
    // The holder's own request, with its grant and revocation, is not theirs to read.
    expect(await historyOf(author)).toEqual(theirs);
    expect(await historyOf(owner)).toEqual(theirs);
  });

  it("keeps the history of someone else's requests hidden from a stranger", async () => {
    await setRequestVisibility("participants");
    expect(await historyOf(stranger)).toEqual({ visible: false, entries: [] });
  });

  it("shows the whole history to the person themselves and to an admin", async () => {
    await setRequestVisibility("participants");
    const everything = { visible: true, entries: wholeHistory() };

    expect(await historyOf(holder)).toEqual(everything);
    expect(await historyOf(admin)).toEqual(everything);
  });

  it("shows everyone the whole history when requests are visible to all", async () => {
    await setRequestVisibility("all");
    expect(await historyOf(stranger)).toEqual({ visible: true, entries: wholeHistory() });
  });
});
