import { afterEach, describe, expect, it } from "bun:test";
import { configureLogging } from "@dopusk/observability";
import { createServicePool } from "../src/pool";

describe("createServicePool", () => {
  let disposeLogging: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await disposeLogging?.();
    disposeLogging = undefined;
  });

  it("reports idle client errors through the structured logger", async () => {
    const lines: string[] = [];
    disposeLogging = await configureLogging({
      component: "test",
      writeLine: (line) => lines.push(line),
    });
    const pool = createServicePool({ connectionString: "postgres://localhost:1/none" });

    pool.emit("error", new Error("idle client lost"));

    const records = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      level: "error",
      message: "PostgreSQL pool idle client error",
    });
    expect(lines[0]).toContain("idle client lost");
    await pool.end();
  });

  it("hands idle client errors to onIdleError instead of the logger", async () => {
    const lines: string[] = [];
    disposeLogging = await configureLogging({
      component: "test",
      writeLine: (line) => lines.push(line),
    });
    const seen: Error[] = [];
    const pool = createServicePool({
      connectionString: "postgres://localhost:1/none",
      onIdleError: (error) => seen.push(error),
    });

    pool.emit("error", new Error("idle client lost"));

    expect(seen.map((error) => error.message)).toEqual(["idle client lost"]);
    expect(lines).toHaveLength(0);
    await pool.end();
  });
});
