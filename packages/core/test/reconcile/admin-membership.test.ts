import { afterAll, beforeAll, expect, test } from "bun:test";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { runSystemReconcile } from "../../src/reconcile";

let tdb: TestDatabase;
const clock = new ManualClock("2026-10-01T10:00:00.000Z");

beforeAll(async () => {
  tdb = await createTestDatabase();
}, 120_000);
afterAll(async () => {
  await tdb?.stop();
}, 60_000);

test("reconciliation sees an administrator's extra ordinary membership", async () => {
  const db = tdb.ownerDb;
  const system = await db
    .insertInto("target_system")
    .values({ code: "sample", name: "Sample", connector_type: "fake", mark: 0 })
    .returning("id")
    .executeTakeFirstOrThrow();
  const person = await db
    .insertInto("person")
    .values({ login: "admin", full_name: "Admin", email: "admin@example.com", status: "active" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("auth_user")
    .values({
      id: "sample-admin",
      name: "Admin",
      email: "admin@example.com",
      role: "admin",
      person_id: person.id,
      locale: "en",
    })
    .execute();
  const account = await db
    .insertInto("external_account")
    .values({
      system_id: system.id,
      external_id: "account-1",
      login: "admin",
      person_id: person.id,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("entitlement")
    .values({
      system_id: system.id,
      code: "sample",
      name: "Sample",
      external_ref: JSON.stringify({ object: "/sample" }),
      reconcile_mode: "observe",
    })
    .execute();
  await db
    .insertInto("external_object")
    .values([
      {
        system_id: system.id,
        kind: "account",
        external_id: "account-1",
        attrs: "{}",
        seen_at: clock.now(),
      },
      {
        system_id: system.id,
        kind: "group",
        external_id: "/sample",
        attrs: "{}",
        seen_at: clock.now(),
      },
      {
        system_id: system.id,
        kind: "membership",
        external_id: "account-1",
        parent_external_id: "/sample",
        attrs: "{}",
        seen_at: clock.now(),
      },
    ])
    .execute();
  const result = await runSystemReconcile(tdb.appDb, system.id, {
    clock,
    ceiling: "observe",
  });
  expect(result).toMatchObject({ status: "done", extraFound: 1 });
  expect(
    await db
      .selectFrom("drift_event")
      .select("id")
      .where("external_account_id", "=", account.id)
      .where("kind", "=", "extra")
      .execute(),
  ).toHaveLength(1);
}, 60_000);
