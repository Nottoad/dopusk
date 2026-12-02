import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { join } from "node:path";
import { grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, type TestDatabase } from "@dopusk/testing";

const REPO_ROOT = join(import.meta.dir, "../../..");
const CLI_MAIN = join(REPO_ROOT, "apps/cli/src/main.ts");
const CONFIG_PATH = join(REPO_ROOT, "config.example.yaml");

async function waitForListeningPort(proc: Bun.Subprocess): Promise<number> {
  if (!proc.stdout || typeof proc.stdout === "number") {
    throw new Error("Expected piped stdout from dopusk worker process");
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
      const match = /dopusk worker listening on http:\/\/[^:]+:(\d+)/.exec(buffer);
      if (match?.[1]) {
        return Number(match[1]);
      }
    }
    throw new Error(`dopusk worker exited before listening. Output: ${buffer}`);
  };

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`dopusk worker did not report listening port in time. Output: ${buffer}`));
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

describe("dopusk worker CLI", () => {
  let testDb: TestDatabase;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    await migratePgBoss(testDb.url);
    await grantAppRolePrivileges(testDb.ownerDb);
  }, 120_000);

  afterAll(async () => {
    await testDb?.stop();
  }, 60_000);

  it("starts dopusk worker against createTestDatabase(), serves /healthz, and stops cleanly on SIGTERM", async () => {
    const proc = Bun.spawn(
      [
        "/usr/bin/env",
        "DOPUSK_ENV=test",
        `DOPUSK_CONFIG=${CONFIG_PATH}`,
        `DOPUSK_DATABASE_URL=${testDb.appUrl}`,
        "DOPUSK_KEYCLOAK_CLIENT_SECRET=cli-probe-kc-secret",
        "GITLAB_ADMIN_TOKEN=cli-probe-gl-token",
        "DOPUSK_HOST=127.0.0.1",
        "DOPUSK_WORKER_PORT=0",
        process.execPath,
        "run",
        CLI_MAIN,
        "worker",
      ],
      {
        cwd: REPO_ROOT,
        stdout: "pipe",
        stderr: "pipe",
      },
    );

    try {
      const port = await waitForListeningPort(proc);
      const res = await fetch(`http://127.0.0.1:${port}/healthz`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: "ok" });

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
