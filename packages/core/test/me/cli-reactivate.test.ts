import { afterAll, beforeAll, expect, it } from "bun:test";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { cliReactivatePerson } from "../../src/index";

let testDb: TestDatabase;
const clock = new ManualClock("2026-09-01T10:00:00.000Z");

beforeAll(async () => {
  testDb = await createTestDatabase();
}, 120_000);

afterAll(async () => {
  await testDb?.stop();
}, 60_000);

it("records the CLI command with the system actor after reactivation", async () => {
  const db = testDb.appDb;
  await db
    .insertInto("person")
    .values({
      login: "cli-reactivate",
      full_name: "CLI Reactivate",
      kind: "employee",
      status: "disabled",
      disabled_at: clock.now(),
    })
    .execute();
  await cliReactivatePerson(db, { login: "cli-reactivate", clock });
  const event = await db
    .selectFrom("audit_event")
    .select(["actor_kind", "actor_login", "details"])
    .where("action", "=", "cli.command")
    .executeTakeFirst();
  expect(event?.actor_kind).toBe("system");
  expect(event?.actor_login).toBe("cli");
  expect((event?.details as { command?: string } | undefined)?.command).toBe("admin reactivate");
});
