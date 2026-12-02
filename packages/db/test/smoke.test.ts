import { describe, expect, it } from "bun:test";
import { configureLogging } from "@dopusk/observability";
import { startPostgres } from "@dopusk/testing";
import { Client } from "pg";
import { createServicePool } from "../src/index";

describe("PostgreSQL testcontainers smoke", () => {
  it("starts PostgreSQL 18 and runs select 1", async () => {
    const pg = await startPostgres();
    const client = new Client({ connectionString: pg.url });
    const pool = createServicePool({ connectionString: pg.url });
    const logLines: string[] = [];
    const disposeLogging = await configureLogging({
      component: "test",
      writeLine: (line) => logLines.push(line),
    });
    try {
      await client.connect();
      const result = await client.query<{ ok: number }>("SELECT 1 AS ok");
      expect(result.rows[0]?.ok).toBe(1);

      expect(pool.listenerCount("error")).toBeGreaterThanOrEqual(1);
      const poolClient = await pool.connect();
      const pidResult = await poolClient.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      poolClient.release();

      const backendPid = pidResult.rows[0]?.pid;
      expect(backendPid).toBeGreaterThan(0);

      await client.query("SELECT pg_terminate_backend($1)", [backendPid]);
      for (let attempt = 0; attempt < 200 && logLines.length === 0; attempt += 1) {
        await Bun.sleep(25);
      }

      expect(logLines.length).toBeGreaterThan(0);
      const afterTerminate = await pool.query<{ ok: number }>("SELECT 1 AS ok");
      expect(afterTerminate.rows[0]?.ok).toBe(1);
    } finally {
      await disposeLogging();
      await pool.end().catch(() => {});
      await client.end().catch(() => {});
      await pg.stop();
    }
  }, 120_000);
});
