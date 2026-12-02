import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DB_APP_ROLE } from "@dopusk/config";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { sql } from "kysely";
import { createKysely, createServicePool, migrateToLatest } from "../src/index";

const PKG_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const DUMP_PATH = join(PKG_DIR, "schema.dump.sql");

function normalizeDump(raw: string): string {
  return `${raw
    .replaceAll("\r\n", "\n")
    .split("\n")
    // PostgreSQL 17.6+/18 pg_dump emits per-run random \restrict / \unrestrict tokens.
    .filter((line) => !line.startsWith("\\restrict ") && !line.startsWith("\\unrestrict "))
    .join("\n")
    .trimEnd()}\n`;
}

async function run(): Promise<void> {
  const update = Bun.argv.includes("--update");
  const container = await new PostgreSqlContainer("postgres:18.6").start();
  const pool = createServicePool({ connectionString: container.getConnectionUri() });
  const db = createKysely(pool);

  try {
    await sql.raw(`CREATE ROLE "${DB_APP_ROLE}" LOGIN`).execute(db);
    await migrateToLatest(db);

    const execResult = await container.exec([
      "pg_dump",
      "--schema-only",
      "--no-owner",
      "--exclude-schema=pgboss",
      "-U",
      container.getUsername(),
      container.getDatabase(),
    ]);

    if (execResult.exitCode !== 0) {
      throw new Error(`pg_dump failed (${execResult.exitCode}): ${execResult.output}`);
    }

    const actual = normalizeDump(execResult.output);

    if (update) {
      writeFileSync(DUMP_PATH, actual, "utf8");
      console.log(`Updated ${DUMP_PATH}`);
      return;
    }

    const expected = normalizeDump(readFileSync(DUMP_PATH, "utf8"));
    if (actual !== expected) {
      console.error("Schema dump mismatch against packages/db/schema.dump.sql");
      const actualLines = actual.split("\n");
      const expectedLines = expected.split("\n");
      const maxLen = Math.max(actualLines.length, expectedLines.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (actualLines[i] !== expectedLines[i]) {
          console.error(`First diff at line ${i + 1}:`);
          console.error(`- expected: ${expectedLines[i] ?? "<eof>"}`);
          console.error(`+ actual:   ${actualLines[i] ?? "<eof>"}`);
          break;
        }
      }
      process.exitCode = 1;
      return;
    }

    console.log("Schema dump matches packages/db/schema.dump.sql");
  } finally {
    await db.destroy().catch(() => {});
    await container.stop().catch(() => {});
  }
}

await run();
