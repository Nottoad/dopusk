import { afterAll, beforeAll, describe, expect, it, spyOn } from "bun:test";
import { join } from "node:path";
import { loadConfig } from "@dopusk/config";
import { createKysely, createServicePool } from "@dopusk/db";
import { type StartedPostgres, startPostgres } from "@dopusk/testing";
import { sql } from "kysely";
import { withDatabase } from "../src/database";

const CONFIG_PATH = join(import.meta.dir, "../../../config.example.yaml");

describe("CLI database pool", () => {
  let pg: StartedPostgres;

  beforeAll(async () => {
    pg = await startPostgres();
  }, 120_000);

  afterAll(async () => {
    await pg?.stop();
  }, 60_000);

  it("reports a lost idle connection on stderr without any logging configured", async () => {
    const config = loadConfig(
      { DOPUSK_ENV: "test", DOPUSK_CONFIG: CONFIG_PATH, DOPUSK_DATABASE_URL: pg.url },
      { profile: "migrate" },
    );
    const stderr = spyOn(console, "error").mockImplementation(() => {});
    const killer = createKysely(createServicePool({ connectionString: pg.url }));
    try {
      await withDatabase(config, async (db) => {
        const { rows } = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(db);
        await sql`SELECT pg_terminate_backend(${rows[0]?.pid})`.execute(killer);
        for (let attempt = 0; attempt < 200 && stderr.mock.calls.length === 0; attempt += 1) {
          await Bun.sleep(25);
        }
      });

      expect(stderr.mock.calls.length).toBeGreaterThan(0);
      expect(String(stderr.mock.calls[0]?.[0])).toContain("PostgreSQL pool idle client error");
    } finally {
      stderr.mockRestore();
      await killer.destroy();
    }
  }, 120_000);
});
