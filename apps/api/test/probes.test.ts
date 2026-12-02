import { describe, expect, it } from "bun:test";
import { type DB, MIGRATION_NAMES } from "@dopusk/db";
import {
  Kysely,
  type PostgresCursor,
  PostgresDialect,
  type PostgresPoolClient,
  type PostgresQueryResult,
} from "kysely";
import { checkDatabaseReady, REQUIRED_MIGRATIONS } from "../src/http/probes";

function createStubDb(
  appliedMigrations: readonly string[] | Error,
): Parameters<typeof checkDatabaseReady>[0] {
  function query<R>(sql: string, parameters: readonly unknown[]): Promise<PostgresQueryResult<R>>;
  function query<R>(cursor: PostgresCursor<R>): PostgresCursor<R>;
  function query<R>(
    sqlOrCursor: string | PostgresCursor<R>,
  ): Promise<PostgresQueryResult<R>> | PostgresCursor<R> {
    if (typeof sqlOrCursor !== "string") {
      return sqlOrCursor;
    }
    if (appliedMigrations instanceof Error) {
      return Promise.reject(appliedMigrations);
    }
    const rows: R[] = JSON.parse(JSON.stringify(appliedMigrations.map((name) => ({ name }))));
    return Promise.resolve({
      command: "SELECT",
      rowCount: appliedMigrations.length,
      oid: 0,
      fields: [],
      rows,
    });
  }

  const client: PostgresPoolClient = {
    query,
    release: () => {},
  };

  return new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: {
        options: {},
        connect: async () => client,
        end: async () => {},
      },
    }),
  });
}

describe("database readiness probe", () => {
  it("uses MIGRATION_NAMES from @dopusk/db as REQUIRED_MIGRATIONS", () => {
    expect(REQUIRED_MIGRATIONS).toBe(MIGRATION_NAMES);
    expect(REQUIRED_MIGRATIONS.length).toBeGreaterThan(0);
  });

  it("returns true only when every migration from @dopusk/db is applied", async () => {
    const allApplied = createStubDb(MIGRATION_NAMES);
    expect(await checkDatabaseReady(allApplied)).toBe(true);

    const missingLast = createStubDb(MIGRATION_NAMES.slice(0, -1));
    expect(await checkDatabaseReady(missingLast)).toBe(false);

    const failing = createStubDb(new Error("connection refused"));
    expect(await checkDatabaseReady(failing)).toBe(false);
  });
});
