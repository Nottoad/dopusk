import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createKysely, createServicePool, type DopuskDatabase, migrateToLatest } from "@dopusk/db";
import { type StartedPostgres, startPostgres } from "@dopusk/testing";
import { sql } from "kysely";
import {
  type Actor,
  AUDIT_ACTION,
  AUDIT_OBJECT_TYPE,
  auditedTransaction,
  listAdminUsers,
  listAuditEvents,
  listCatalog,
  listPeople,
  listRequests,
  listSnapshotObjects,
} from "../../src/index";

describe("people search in a C locale database", () => {
  let postgres: StartedPostgres;
  let db: DopuskDatabase;
  const actor: Actor = {
    kind: "user",
    userId: "search-user",
    personId: 1,
    login: "search-user",
    role: "admin",
    locale: "en",
  };

  beforeAll(async () => {
    postgres = await startPostgres();
    const initialDb = createKysely(createServicePool({ connectionString: postgres.url }));
    try {
      await sql`CREATE DATABASE search_c TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`.execute(
        initialDb,
      );
    } finally {
      await initialDb.destroy();
    }
    const url = new URL(postgres.url);
    url.pathname = "/search_c";
    db = createKysely(createServicePool({ connectionString: url.toString() }));
    await migrateToLatest(db);
    const person = await db
      .insertInto("person")
      .values({
        login: "sample.person",
        full_name: "Николай Марков",
        kind: "employee",
        status: "active",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const system = await db
      .insertInto("target_system")
      .values({ code: "sample", name: "Sample", connector_type: "keycloak", mark: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("external_object")
      .values({
        system_id: system.id,
        kind: "group",
        external_id: "УЧЕТ",
        name: "Доступ к снимку",
      })
      .execute();
    await db
      .insertInto("entitlement")
      .values({
        system_id: system.id,
        code: "sample",
        name: "Доступ к проекту",
        external_ref: JSON.stringify({ object: "/sample" }),
        approval_class: "standard",
        is_requestable: true,
      })
      .execute();
    await db
      .insertInto("request")
      .values({ author_id: person.id, beneficiary_id: person.id, justification: "Example" })
      .execute();
    await db
      .insertInto("auth_user")
      .values({
        id: "sample-user",
        name: "Николай Марков",
        email: "sample@example.com",
        email_verified: true,
        role: "user",
        person_id: person.id,
        locale: "en",
      })
      .execute();
    await auditedTransaction(
      db,
      { actor: { kind: "system", login: "Николай" } },
      async ({ audit }) => {
        const receipt = await audit({
          action: AUDIT_ACTION.CLI_COMMAND_EXECUTED,
          objectType: AUDIT_OBJECT_TYPE.CLI,
        });
        return { result: receipt.event.id, audit: receipt };
      },
    );
  });

  afterAll(async () => {
    await db?.destroy();
    await postgres?.stop();
  });

  it("uses the C locale and has ICU case conversion", async () => {
    const result = await sql<{ c_lower: string; icu_lower: string; c_ilike: boolean }>`
      select lower('Николай') as c_lower,
        lower('Николай' collate "und-x-icu") as icu_lower,
        'Николай' ilike 'николай' as c_ilike
    `.execute(db);
    expect(result.rows[0]).toEqual({ c_lower: "Николай", icu_lower: "николай", c_ilike: false });
  });

  it.each(["Николай", "николай"])("finds a person for %s", async (q) => {
    const result = await listPeople(db, actor, { q });
    expect(result.items.map((person) => person.fullName)).toEqual(["Николай Марков"]);
  });

  it("finds admin users by case-insensitive name", async () => {
    const result = await listAdminUsers(db, actor, { q: "николай" });
    expect(result.items.map((user) => user.id)).toEqual(["sample-user"]);
  });

  it("finds catalog items by case-insensitive name", async () => {
    const result = await listCatalog(db, actor, { q: "доступ" });
    expect(result.items.map((item) => item.name)).toEqual(["Доступ к проекту"]);
  });

  it("finds requests by case-insensitive person name", async () => {
    const result = await listRequests(db, actor, { q: "николай", scope: "all" });
    expect(result.items).toHaveLength(1);
  });

  it.each(["доступ", "учет"])("finds snapshot objects for %s", async (q) => {
    const result = await listSnapshotObjects(db, actor, "sample", { q });
    expect(result.items.map((item) => item.externalId)).toEqual(["УЧЕТ"]);
  });

  it("filters audit actors without depending on the database locale", async () => {
    const result = await listAuditEvents(db, actor, { actor: "николай" });
    expect(result.items.map((event) => event.actorLogin)).toEqual(["Николай"]);
  });

  it.each(["%", "_", "\\"])("treats %s as a literal in searches", async (q) => {
    expect((await listPeople(db, actor, { q })).items).toHaveLength(0);
    expect((await listCatalog(db, actor, { q })).items).toHaveLength(0);
    expect((await listRequests(db, actor, { q, scope: "all" })).items).toHaveLength(0);
    expect((await listAdminUsers(db, actor, { q })).items).toHaveLength(0);
    expect((await listSnapshotObjects(db, actor, "sample", { q })).items).toHaveLength(0);
  });

  it("rejects NUL bytes in search filters", async () => {
    await expect(listPeople(db, actor, { q: "\0" })).rejects.toThrow();
    await expect(listCatalog(db, actor, { q: "\0" })).rejects.toThrow();
    await expect(listRequests(db, actor, { q: "\0", scope: "all" })).rejects.toThrow();
    await expect(listAdminUsers(db, actor, { q: "\0" })).rejects.toThrow();
    await expect(listAuditEvents(db, actor, { actor: "\0" })).rejects.toThrow();
    await expect(listSnapshotObjects(db, actor, "sample", { q: "\0" })).rejects.toThrow();
  });
});
