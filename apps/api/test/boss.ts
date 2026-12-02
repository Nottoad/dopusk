import { createApiBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import type { TestDatabase } from "@dopusk/testing";
import type { PgBoss } from "pg-boss";

// A queue client that never connects unless a test enqueues a job: the API starts it lazily,
// and the address is unreachable, so an unexpected enqueue fails loudly.
export function createIdleBoss(): PgBoss {
  return createApiBoss("postgres://user:pass@127.0.0.1:1/dopusk");
}

// For tests whose requests enqueue jobs or send notifications: the queue schema must exist and
// the app role must be allowed to use it before the first `createTestBoss`.
export async function prepareTestQueue(testDb: TestDatabase): Promise<void> {
  await migratePgBoss(testDb.url);
  await grantAppRolePrivileges(testDb.ownerDb);
}

export function createTestBoss(testDb: TestDatabase): PgBoss {
  const boss = createApiBoss(testDb.appUrl);
  boss.on("error", () => {});
  return boss;
}
