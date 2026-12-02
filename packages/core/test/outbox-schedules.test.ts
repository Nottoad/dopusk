import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createWorkerBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { createOutboxRegistry, createWorkerRunner } from "../src/index";

describe("worker runner schedule reconciliation", () => {
  let tdb: TestDatabase;

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
  }, 120_000);

  afterAll(async () => {
    await tdb?.stop();
  }, 60_000);

  it("runs a seconds-field schedule more than once per minute", async () => {
    let runs = 0;
    const boss = createWorkerBoss(tdb.appUrl, { cronMonitorIntervalSeconds: 1 });
    const runner = createWorkerRunner({
      db: tdb.appDb,
      boss,
      clock: new ManualClock("2026-06-01T14:00:00.000Z"),
      registry: createOutboxRegistry(),
      schedules: [
        {
          name: "sched.seconds",
          cron: "* * * * * *",
          handler: async () => {
            runs++;
          },
        },
      ],
      pollingIntervalSeconds: 0.5,
    });
    await runner.start();
    try {
      const deadline = Date.now() + 10_000;
      while (runs < 2 && Date.now() < deadline) await Bun.sleep(100);
      expect(runs).toBeGreaterThanOrEqual(2);
    } finally {
      await runner.stop();
    }
  }, 30_000);

  it("unschedules stale schedules absent from the current set on start while keeping active ones", async () => {
    const clock = new ManualClock("2026-06-01T14:00:00.000Z");
    const registry = createOutboxRegistry();

    const boss1 = createWorkerBoss(tdb.appUrl);
    boss1.on("error", () => {});
    const runner1 = createWorkerRunner({
      db: tdb.appDb,
      boss: boss1,
      clock,
      registry,
      schedules: [
        { name: "sched.keep", cron: "0 * * * *", handler: async () => {} },
        { name: "sched.remove", cron: "0 * * * *", handler: async () => {} },
        {
          name: "sched.keyed",
          cron: "0 * * * *",
          handler: async () => {},
          options: { key: "old-key" },
        },
        {
          name: "sched.keyed",
          cron: "0 * * * *",
          handler: async () => {},
          options: { key: "keep-key" },
        },
      ],
      pollingIntervalSeconds: 0.5,
    });

    await runner1.start();
    try {
      const before = await boss1.getSchedules();
      expect(before.map((s) => `${s.name}:${s.key}`).sort()).toEqual([
        "sched.keep:",
        "sched.keyed:keep-key",
        "sched.keyed:old-key",
        "sched.remove:",
      ]);
    } finally {
      await runner1.stop();
    }

    const boss2 = createWorkerBoss(tdb.appUrl);
    boss2.on("error", () => {});
    const runner2 = createWorkerRunner({
      db: tdb.appDb,
      boss: boss2,
      clock,
      registry,
      schedules: [
        { name: "sched.keep", cron: "0 * * * *", handler: async () => {} },
        {
          name: "sched.keyed",
          cron: "0 * * * *",
          handler: async () => {},
          options: { key: "keep-key" },
        },
      ],
      pollingIntervalSeconds: 0.5,
    });

    await runner2.start();
    try {
      const after = await boss2.getSchedules();
      expect(after.map((s) => `${s.name}:${s.key}`).sort()).toEqual([
        "sched.keep:",
        "sched.keyed:keep-key",
      ]);
    } finally {
      await runner2.stop();
    }
  }, 30_000);

  it("removes all schedules when started with an empty schedule list", async () => {
    const clock = new ManualClock("2026-06-01T14:00:00.000Z");
    const registry = createOutboxRegistry();

    const boss1 = createWorkerBoss(tdb.appUrl);
    boss1.on("error", () => {});
    const runner1 = createWorkerRunner({
      db: tdb.appDb,
      boss: boss1,
      clock,
      registry,
      schedules: [{ name: "sched.stale", cron: "0 * * * *", handler: async () => {} }],
      pollingIntervalSeconds: 0.5,
    });
    await runner1.start();
    await runner1.stop();

    const boss2 = createWorkerBoss(tdb.appUrl);
    boss2.on("error", () => {});
    const runner2 = createWorkerRunner({
      db: tdb.appDb,
      boss: boss2,
      clock,
      registry,
      schedules: [],
      pollingIntervalSeconds: 0.5,
    });
    await runner2.start();
    try {
      expect(await boss2.getSchedules()).toEqual([]);
    } finally {
      await runner2.stop();
    }
  }, 30_000);
});
