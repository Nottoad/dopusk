import { DB_APP_ROLE } from "@dopusk/config";
import {
  createKysely,
  createServicePool,
  type DopuskDatabase,
  grantAppRolePrivileges,
  migrateToLatest,
} from "@dopusk/db";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { sql } from "kysely";
import type { Pool } from "pg";

export { ManualClock } from "./clock";

export interface StartedPostgres {
  url: string;
  exec: (command: string[]) => Promise<{ exitCode: number; output: string }>;
  stop: () => Promise<void>;
}

export async function startPostgres(image = "postgres:18.6"): Promise<StartedPostgres> {
  const container = await new PostgreSqlContainer(image).start();
  return {
    url: container.getConnectionUri(),
    exec: (command) => container.exec(command),
    stop: async () => {
      await container.stop();
    },
  };
}

export interface TestDatabase {
  url: string;
  appUrl: string;
  ownerPool: Pool;
  appPool: Pool;
  ownerDb: DopuskDatabase;
  appDb: DopuskDatabase;
  stop: () => Promise<void>;
}

const TEST_APP_ROLE_AUTH = "dopusk_test_app";

function buildRoleConnectionString(baseUrl: string, role: string, credential: string): string {
  const parsed = new URL(baseUrl);
  parsed.username = role;
  parsed.password = credential;
  return parsed.toString();
}

export async function createTestDatabase(image = "postgres:18.6"): Promise<TestDatabase> {
  const pg = await startPostgres(image);
  const ownerPool = createServicePool({ connectionString: pg.url });
  const ownerDb = createKysely(ownerPool);

  try {
    await sql
      .raw(`CREATE ROLE "${DB_APP_ROLE}" LOGIN PASSWORD '${TEST_APP_ROLE_AUTH}'`)
      .execute(ownerDb);
    await migrateToLatest(ownerDb);
    await grantAppRolePrivileges(ownerDb);

    const appUrl = buildRoleConnectionString(pg.url, DB_APP_ROLE, TEST_APP_ROLE_AUTH);
    const appPool = createServicePool({ connectionString: appUrl });
    const appDb = createKysely(appPool);

    return {
      url: pg.url,
      appUrl,
      ownerPool,
      appPool,
      ownerDb,
      appDb,
      stop: async () => {
        await appDb.destroy().catch(() => {});
        await ownerDb.destroy().catch(() => {});
        await pg.stop();
      },
    };
  } catch (error) {
    await ownerDb.destroy().catch(() => {});
    await pg.stop().catch(() => {});
    throw error;
  }
}
