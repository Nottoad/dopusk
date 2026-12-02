import { expect, it } from "bun:test";
import { createApiBoss, createWorkerBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, ManualClock } from "@dopusk/testing";
import { createOutboxRegistry, createWorkerRunner, enqueueOutboxTask } from "../src/index";

async function waitUntil(predicate: () => Promise<boolean>, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await Bun.sleep(100);
  }
  throw new Error(`Timed out after ${timeoutMs}ms`);
}

it("does not let throwing failure handlers starve other failed tasks", async () => {
  const tdb = await createTestDatabase();
  const apiBoss = createApiBoss(tdb.appUrl);
  apiBoss.on("error", () => {});
  try {
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
    const system = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "fairness", name: "Fairness", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    await apiBoss.start();
    const tasks = [];
    for (const key of ["poison-1", "poison-2", "healthy"]) {
      const task = await tdb.appDb.transaction().execute((trx) =>
        enqueueOutboxTask(trx, apiBoss, {
          operation: "check_connection",
          systemId: system.id,
          idempotencyKey: key,
          retryLimit: 0,
        }),
      );
      tasks.push(task);
      await tdb.appDb
        .updateTable("outbox_task")
        .set({
          status: "failed",
          last_error: '[outbox failure handler pending] {"kind":"permanent","message":"failed"}',
        })
        .where("id", "=", task.id)
        .execute();
    }
    const calls: string[] = [];
    const poisonAttempts: number[] = [];
    const registry = createOutboxRegistry().register("check_connection", {
      execute: async () => {},
      onFailure: async (_trx, task) => {
        calls.push(task.idempotencyKey);
        if (task.idempotencyKey === "poison-1") poisonAttempts.push(Date.now());
        if (task.idempotencyKey.startsWith("poison-")) throw new Error("failure handler error");
      },
    });
    const runner = createWorkerRunner({
      db: tdb.appDb,
      boss: createWorkerBoss(tdb.appUrl),
      registry,
      clock: new ManualClock("2026-06-01T00:00:00.000Z"),
      pollingIntervalSeconds: 0.5,
      logger: { info: () => {}, error: () => {} },
    });
    await runner.start();
    try {
      await waitUntil(async () => calls.includes("healthy"), 6_000);
      expect(calls).toContain("poison-1");
      expect(calls).toContain("poison-2");
      await waitUntil(async () => poisonAttempts.length >= 2, 6_000);
      expect((poisonAttempts[1] ?? 0) - (poisonAttempts[0] ?? 0)).toBeGreaterThanOrEqual(1_000);
      const healthy = tasks[2];
      if (!healthy) throw new Error("missing healthy task");
      await waitUntil(async () => {
        const row = await tdb.appDb
          .selectFrom("outbox_task")
          .select("last_error")
          .where("id", "=", healthy.id)
          .executeTakeFirst();
        return row?.last_error === "failed";
      });
    } finally {
      await runner.stop();
    }
  } finally {
    await apiBoss.stop();
    await tdb.stop();
  }
}, 60_000);

it("keeps a timed-out failure handler durable without blocking other tasks", async () => {
  const tdb = await createTestDatabase();
  const apiBoss = createApiBoss(tdb.appUrl);
  apiBoss.on("error", () => {});
  let child: ReturnType<typeof Bun.spawn> | undefined;
  try {
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
    const system = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "recovery", name: "Recovery", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    await apiBoss.start();
    const failed = await tdb.appDb.transaction().execute((trx) =>
      enqueueOutboxTask(trx, apiBoss, {
        operation: "check_connection",
        systemId: system.id,
        idempotencyKey: "hanging-failure-handler",
        retryLimit: 0,
        expireInSeconds: 1,
      }),
    );
    const childCode = [
      'import { createKysely, createServicePool, createWorkerBoss } from "@dopusk/db";',
      'import { createOutboxRegistry, createWorkerRunner, TaskError } from "./src/index.ts";',
      "const [url] = Bun.argv.slice(1);",
      "if (!url) process.exit(2);",
      "const db = createKysely(createServicePool({ connectionString: url, max: 4 }));",
      "const registry = createOutboxRegistry().register('check_connection', {",
      "  execute: async (task) => {",
      "    if (task.idempotencyKey !== 'independent-task') throw new TaskError('permanent', 'permanent failure');",
      "    return { ok: true };",
      "  },",
      "  onFailure: async (_trx, task) => {",
      "    if (task.idempotencyKey === 'hanging-failure-handler') { console.log('FAILURE_HANDLER_ENTERED'); await new Promise(() => {}); }",
      "  },",
      "});",
      "const boss = createWorkerBoss(url, { superviseIntervalSeconds: 1, monitorIntervalSeconds: 1 });",
      "const clock = { now: () => new Date('2026-06-01T00:00:00.000Z') };",
      "await createWorkerRunner({ db, boss, registry, clock, pollingIntervalSeconds: 0.5 }).start();",
    ].join("\n");
    const spawned = Bun.spawn([process.execPath, "-e", childCode, tdb.appUrl], {
      cwd: new URL("..", import.meta.url).pathname,
      stdout: "pipe",
      stderr: "ignore",
    });
    child = spawned;
    const childOutput = new Response(spawned.stdout).text();
    await waitUntil(async () => {
      const row = await tdb.appDb
        .selectFrom("outbox_task")
        .select(["status", "last_error"])
        .where("id", "=", failed.id)
        .executeTakeFirst();
      return (
        row?.status === "failed" && row.last_error?.includes("failure handler pending") === true
      );
    });
    await Bun.sleep(2_000);
    const other = await tdb.appDb.transaction().execute((trx) =>
      enqueueOutboxTask(trx, apiBoss, {
        operation: "check_connection",
        systemId: system.id,
        idempotencyKey: "independent-task",
      }),
    );
    await waitUntil(async () => {
      const row = await tdb.appDb
        .selectFrom("outbox_task")
        .select("status")
        .where("id", "=", other.id)
        .executeTakeFirst();
      return row?.status === "done";
    });
    const otherFailure = await tdb.appDb.transaction().execute((trx) =>
      enqueueOutboxTask(trx, apiBoss, {
        operation: "check_connection",
        systemId: system.id,
        idempotencyKey: "independent-failure",
      }),
    );
    await waitUntil(async () => {
      const row = await tdb.appDb
        .selectFrom("outbox_task")
        .select(["status", "last_error"])
        .where("id", "=", otherFailure.id)
        .executeTakeFirst();
      return row?.status === "failed";
    });
    await Bun.sleep(3_000);
    const otherFailureRow = await tdb.appDb
      .selectFrom("outbox_task")
      .select("last_error")
      .where("id", "=", otherFailure.id)
      .executeTakeFirstOrThrow();
    expect(otherFailureRow.last_error).toBe("permanent failure");
    child.kill("SIGKILL");
    await child.exited;
    expect(await childOutput).toContain("FAILURE_HANDLER_ENTERED");

    const registry = createOutboxRegistry().register("check_connection", {
      execute: async () => {
        throw new Error("unexpected execution");
      },
      onFailure: async (trx) => {
        await trx
          .updateTable("target_system")
          .set({ name: "Recovered" })
          .where("id", "=", system.id)
          .execute();
      },
    });
    const runner = createWorkerRunner({
      db: tdb.appDb,
      boss: createWorkerBoss(tdb.appUrl),
      registry,
      clock: new ManualClock("2026-06-01T00:00:00.000Z"),
      pollingIntervalSeconds: 0.5,
    });
    await runner.start();
    try {
      await waitUntil(async () => {
        const row = await tdb.appDb
          .selectFrom("outbox_task")
          .select("last_error")
          .where("id", "=", failed.id)
          .executeTakeFirst();
        return row?.last_error === "permanent failure";
      });
      const row = await tdb.appDb
        .selectFrom("target_system")
        .select("name")
        .where("id", "=", system.id)
        .executeTakeFirstOrThrow();
      expect(row.name).toBe("Recovered");
    } finally {
      await runner.stop();
    }
  } finally {
    if (child && child.exitCode === null) {
      child.kill("SIGKILL");
      await child.exited;
    }
    await apiBoss.stop();
    await tdb.stop();
  }
}, 90_000);
