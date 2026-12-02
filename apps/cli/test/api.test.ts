import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { join } from "node:path";
import { createTestDatabase, type TestDatabase } from "@dopusk/testing";

const REPO_ROOT = join(import.meta.dir, "../../..");
const CLI_MAIN = join(REPO_ROOT, "apps/cli/src/main.ts");
const CONFIG_PATH = join(REPO_ROOT, "config.example.yaml");

async function waitForListeningPort(proc: Bun.Subprocess): Promise<number> {
  if (!proc.stdout || typeof proc.stdout === "number") {
    throw new Error("Expected piped stdout from dopusk api process");
  }
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let timer: ReturnType<typeof setTimeout> | undefined;

  const readLoop = async (): Promise<number> => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const match = /dopusk api listening on http:\/\/[^:]+:(\d+)/.exec(buffer);
      if (match?.[1]) {
        return Number(match[1]);
      }
    }
    throw new Error(`dopusk api exited before listening. Output: ${buffer}`);
  };

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`dopusk api did not report listening port in time. Output: ${buffer}`));
    }, 15_000);
  });

  try {
    return await Promise.race([readLoop(), timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    reader.releaseLock();
  }
}

describe("dopusk api CLI", () => {
  let testDb: TestDatabase;

  beforeAll(async () => {
    testDb = await createTestDatabase();
  }, 120_000);

  afterAll(async () => {
    await testDb?.stop();
  }, 60_000);

  it("starts dopusk api against createTestDatabase(), serves /healthz, /readyz, and /api 404, and stops on SIGTERM", async () => {
    const proc = Bun.spawn(
      [
        "/usr/bin/env",
        "DOPUSK_ENV=test",
        `DOPUSK_CONFIG=${CONFIG_PATH}`,
        `DOPUSK_DATABASE_URL=${testDb.appUrl}`,
        "DOPUSK_AUTH_SECRET=cli-probe-session-secret",
        "DOPUSK_OIDC_CLIENT_SECRET=cli-probe-oidc-secret",
        "DOPUSK_HOST=127.0.0.1",
        "DOPUSK_PORT=0",
        process.execPath,
        "run",
        CLI_MAIN,
        "api",
      ],
      {
        cwd: REPO_ROOT,
        stdout: "pipe",
        stderr: "pipe",
      },
    );

    try {
      const port = await waitForListeningPort(proc);
      const baseUrl = `http://127.0.0.1:${port}`;

      const healthRes = await fetch(`${baseUrl}/healthz`);
      expect(healthRes.status).toBe(200);
      expect(await healthRes.json()).toEqual({ status: "ok" });

      const readyRes = await fetch(`${baseUrl}/readyz`);
      expect(readyRes.status).toBe(200);
      expect(await readyRes.json()).toEqual({ status: "ready" });

      const apiWithoutSession = await fetch(`${baseUrl}/api/probe-missing`);
      expect(apiWithoutSession.status).toBe(401);
      expect((await apiWithoutSession.json()).code).toBe("unauthenticated");
      expect(apiWithoutSession.headers.get("x-content-type-options")).toBe("nosniff");

      proc.kill("SIGTERM");
      const exitCode = await proc.exited;
      expect(exitCode).toBe(0);
    } finally {
      if (proc.exitCode === null) {
        proc.kill("SIGKILL");
        await proc.exited;
      }
    }
  }, 30_000);
});
