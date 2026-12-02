import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { DopuskDatabase } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import {
  type Actor,
  evaluateOidcSignIn,
  evaluateOidcSignInWithBootstrap,
  updateAdminSettings,
} from "../../src/index";

describe("registration setting in the sign-in decision", () => {
  let testDb: TestDatabase;
  let db: DopuskDatabase;
  const clock = new ManualClock("2026-06-15T12:00:00.000Z");
  let adminActor: Actor;
  let revision = 1;
  let existingUserId: string;
  const errors: string[] = [];
  const logger = { error: (message: string) => errors.push(message) };

  async function createUser(login: string, email: string) {
    const person = await db
      .insertInto("person")
      .values({ login, full_name: login, email, kind: "employee", status: "active" })
      .returning(["id"])
      .executeTakeFirstOrThrow();
    const userId = `u-${login}`;
    await db
      .insertInto("auth_user")
      .values({
        id: userId,
        name: login,
        email,
        email_verified: true,
        role: "user",
        banned: false,
        person_id: person.id,
        locale: "en",
      })
      .execute();
    return { userId, personId: person.id };
  }

  async function saveRegistration(registration: {
    mode?: "closed" | "domain" | "open";
    allowedDomains?: string[];
  }) {
    const saved = await updateAdminSettings(
      db,
      adminActor,
      { settings: { registration }, revision },
      { clock },
    );
    revision = saved.revision;
    return saved;
  }

  function firstSignIn(email: string, emailVerified = true) {
    return evaluateOidcSignIn(db, {
      action: "create-user",
      sub: `sub-${email}`,
      email,
      emailVerified,
      identitySystem: "keycloak",
      clock,
      logger,
    });
  }

  beforeAll(async () => {
    testDb = await createTestDatabase();
    db = testDb.appDb;
    const admin = await createUser("admin.one", "admin.one@example.com");
    adminActor = {
      kind: "user",
      userId: admin.userId,
      personId: Number(admin.personId),
      login: "admin.one",
      role: "admin",
      locale: "en",
    };
    existingUserId = (await createUser("already.in", "already.in@example.com")).userId;
  }, 120_000);

  afterAll(async () => {
    await testDb?.stop();
  }, 60_000);

  it("rejects an unknown person by default but lets the bootstrap admin in while no admin exists", async () => {
    const rows = await db.selectFrom("setting").select(["key"]).execute();
    expect(rows).toEqual([]);

    expect(await firstSignIn("someone@example.com")).toEqual({
      allowed: false,
      reason: "registration_closed",
    });

    const bootstrap = await evaluateOidcSignInWithBootstrap(db, {
      action: "create-user",
      email: "First.Admin@example.com",
      emailVerified: true,
      identitySystem: "keycloak",
      bootstrapAdmin: "first.admin@example.com",
      clock,
    });
    expect(bootstrap).toEqual({ allowed: true, matchedStep: "bootstrap_admin" });
  }, 60_000);

  it("matches the exact email domain only and applies a change on the next attempt", async () => {
    await saveRegistration({ mode: "domain", allowedDomains: ["Example.com", "example.org"] });

    expect(await firstSignIn("new.one@example.com")).toEqual({
      allowed: true,
      matchedStep: "registration_domain",
    });
    expect(await firstSignIn("New.Two@EXAMPLE.org")).toEqual({
      allowed: true,
      matchedStep: "registration_domain",
    });

    for (const domain of [
      "other.test",
      "sub.example.com",
      "example.com.evil.test",
      "evil-example.com",
      "ex\u0430mple.com",
      "b@example.com",
      "example.com.",
    ]) {
      expect(await firstSignIn(`a@${domain}`)).toEqual({
        allowed: false,
        reason: "domain_not_allowed",
      });
    }
    expect(await firstSignIn("unverified@example.com", false)).toEqual({
      allowed: false,
      reason: "domain_not_allowed",
    });

    await saveRegistration({ allowedDomains: ["example.org"] });
    expect(await firstSignIn("new.one@example.com")).toEqual({
      allowed: false,
      reason: "domain_not_allowed",
    });

    await saveRegistration({ mode: "closed" });
    expect(await firstSignIn("new.two@example.org")).toEqual({
      allowed: false,
      reason: "registration_closed",
    });

    // The list survives a mode change and a person who already signed in is not affected.
    const stored = await db
      .selectFrom("setting")
      .select(["value"])
      .where("key", "=", "registration")
      .executeTakeFirstOrThrow();
    expect(stored.value).toEqual({ mode: "closed", allowedDomains: ["example.org"] });
    expect(
      await evaluateOidcSignIn(db, {
        action: "sign-in",
        userId: existingUserId,
        sub: "sub-already-in",
        email: "already.in@example.com",
        emailVerified: true,
        identitySystem: "keycloak",
        clock,
      }),
    ).toMatchObject({ allowed: true, matchedStep: "auth_account" });

    await saveRegistration({ mode: "open" });
    expect(await firstSignIn("anyone@example.net", false)).toEqual({
      allowed: true,
      matchedStep: "registration_open",
    });
  }, 60_000);

  it("rejects an invalid registration update with the field path", async () => {
    const rejects = async (registration: object, path: string) => {
      const error = await updateAdminSettings(
        db,
        adminActor,
        { settings: { registration }, revision } as Parameters<typeof updateAdminSettings>[2],
        { clock },
      ).catch((err: unknown) => err);
      expect(error).toMatchObject({ code: "validation" });
      const issues = (error as { details?: { issues?: Array<{ path: string }> } }).details?.issues;
      expect(issues?.map((issue) => issue.path)).toContain(path);
    };

    await saveRegistration({ mode: "closed", allowedDomains: [] });
    await rejects({ mode: "domain" }, "settings.registration.allowedDomains");
    await rejects({ allowedDomains: ["a@example.com"] }, "settings.registration.allowedDomains.0");
    await rejects({ allowedDomains: ["*.example.com"] }, "settings.registration.allowedDomains.0");
    await rejects({ allowedDomains: ["exa mple.com"] }, "settings.registration.allowedDomains.0");
    await rejects({ allowedDomains: ["localhost"] }, "settings.registration.allowedDomains.0");
    await rejects(
      { allowedDomains: ["example.com", "EXAMPLE.com"] },
      "settings.registration.allowedDomains.1",
    );
    await expect(
      updateAdminSettings(
        db,
        adminActor,
        { settings: { registration: { mode: "closed" } }, revision: revision - 1 },
        { clock },
      ),
    ).rejects.toMatchObject({ code: "conflict" });

    const saved = await saveRegistration({ allowedDomains: ["MiXed.Example.com"] });
    expect(saved.settings.registration.allowedDomains).toEqual(["mixed.example.com"]);

    const audit = await db
      .selectFrom("audit_event")
      .select(["details"])
      .where("action", "=", "settings.changed")
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    expect(audit.details).toMatchObject({
      before: { registration: { mode: "closed", allowedDomains: [] } },
      after: { registration: { mode: "closed", allowedDomains: ["mixed.example.com"] } },
    });
  }, 60_000);

  it("treats an unreadable stored value as closed and ignores a broken unrelated key", async () => {
    await saveRegistration({ mode: "open" });
    await db
      .insertInto("setting")
      .values({
        key: "terms",
        value: JSON.stringify({ broken: true }),
        revision,
        updated_at: clock.now(),
      })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value: JSON.stringify({ broken: true }) }))
      .execute();
    expect(await firstSignIn("still.open@example.com")).toEqual({
      allowed: true,
      matchedStep: "registration_open",
    });

    await db
      .updateTable("setting")
      .set({ value: JSON.stringify({ mode: "domain", allowedDomains: [] }) })
      .where("key", "=", "registration")
      .execute();
    expect(await firstSignIn("still.open@example.com")).toEqual({
      allowed: false,
      reason: "registration_closed",
    });
    expect(errors).toHaveLength(1);
  }, 60_000);
});
