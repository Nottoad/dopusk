import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestDatabase, type TestDatabase } from "@dopusk/testing";
import { sql } from "kysely";
import { listMigrationNames, MIGRATION_NAMES } from "../src/index";

describe("migration catalog", () => {
  const tempDirs: string[] = [];
  let tdb: TestDatabase;

  beforeAll(async () => {
    tdb = await createTestDatabase();
  }, 120_000);

  afterAll(async () => {
    await tdb?.stop();
  }, 60_000);

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lists TypeScript migration files in sorted order while ignoring declaration and non-TS files", () => {
    const dir = mkdtempSync(join(tmpdir(), "dopusk-migrations-"));
    tempDirs.push(dir);

    writeFileSync(join(dir, "002_second.ts"), "export async function up() {}\n");
    writeFileSync(join(dir, "001_first.ts"), "export async function up() {}\n");
    writeFileSync(join(dir, "003_third.mts"), "export async function up() {}\n");
    writeFileSync(join(dir, "004_ignore.d.ts"), "export type Ignored = string;\n");
    writeFileSync(join(dir, "README.md"), "# ignore\n");

    expect(listMigrationNames(dir)).toEqual(["001_first", "002_second", "003_third"]);
  });

  it("exports MIGRATION_NAMES matching the migrations applied by migrateToLatest", async () => {
    const applied = await sql<{ name: string }>`
      SELECT name FROM kysely_migration ORDER BY name
    `.execute(tdb.ownerDb);

    expect(MIGRATION_NAMES.length).toBeGreaterThan(0);
    expect([...MIGRATION_NAMES]).toEqual(applied.rows.map((row) => row.name));
  });
});
