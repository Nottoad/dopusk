import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createApiBoss, createWorkerBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { sql } from "kysely";
import {
  type Actor,
  AppError,
  createOutboxRegistry,
  createWorkerRunner,
  getTaskStatus,
  requestSystemCheck,
  requestSystemRefresh,
  TaskError,
} from "../../src/index";

describe("core on-demand tasks and polling status", () => {
  let tdb: TestDatabase;
  let apiBoss: ReturnType<typeof createApiBoss>;
  let systemId: string;
  let adminActor: Actor;
  let requesterActor: Actor;
  let otherUserActor: Actor;

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);

    const adminPerson = await tdb.ownerDb
      .insertInto("person")
      .values({ login: "admin-task", full_name: "Admin Task", status: "active" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const requesterPerson = await tdb.ownerDb
      .insertInto("person")
      .values({ login: "req-task", full_name: "Requester Task", status: "active" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const otherPerson = await tdb.ownerDb
      .insertInto("person")
      .values({ login: "other-task", full_name: "Other Task", status: "active" })
      .returning("id")
      .executeTakeFirstOrThrow();

    adminActor = {
      kind: "user",
      userId: "u-admin",
      personId: Number(adminPerson.id),
      login: "admin-task",
      role: "admin",
      locale: "en",
    };
    requesterActor = {
      kind: "user",
      userId: "u-req",
      personId: Number(requesterPerson.id),
      login: "req-task",
      role: "user",
      locale: "en",
    };
    otherUserActor = {
      kind: "user",
      userId: "u-other",
      personId: Number(otherPerson.id),
      login: "other-task",
      role: "user",
      locale: "en",
    };

    const sys = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "task-sys", name: "Task System", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    systemId = sys.id;

    apiBoss = createApiBoss(tdb.appUrl);
    apiBoss.on("error", () => {});
    await apiBoss.start();
  }, 120_000);

  afterAll(async () => {
    await apiBoss?.stop();
    await tdb?.stop();
  }, 60_000);

  it("enqueues refresh_snapshot and check_connection for admin and rejects non-admin", async () => {
    await expect(
      requestSystemRefresh(tdb.appDb, apiBoss, requesterActor, "task-sys"),
    ).rejects.toMatchObject({ code: "forbidden" });

    await expect(
      requestSystemCheck(tdb.appDb, apiBoss, adminActor, "unknown-system"),
    ).rejects.toMatchObject({ code: "not_found" });

    const refreshAccepted = await requestSystemRefresh(tdb.appDb, apiBoss, adminActor, "task-sys");
    expect(refreshAccepted.taskId).toBeGreaterThan(0);

    // Repeating while queued returns the same deduplicated taskId
    const duplicateRefresh = await requestSystemRefresh(tdb.appDb, apiBoss, adminActor, "task-sys");
    expect(duplicateRefresh.taskId).toBe(refreshAccepted.taskId);

    const checkAccepted = await requestSystemCheck(tdb.appDb, apiBoss, adminActor, "task-sys");
    expect(checkAccepted.taskId).toBeGreaterThan(0);
    expect(checkAccepted.taskId).not.toBe(refreshAccepted.taskId);

    const taskView = await getTaskStatus(tdb.appDb, adminActor, refreshAccepted.taskId);
    expect(taskView.id).toBe(refreshAccepted.taskId);
    expect(taskView.operation).toBe("refresh_snapshot");
    expect(taskView.status).toBe("queued");
    expect(taskView.attempts).toBe(0);
  });

  it("allows requester and admin to read task status, denies another regular user, and maps failed tasks to reason codes", async () => {
    const ownTask = await tdb.appDb
      .insertInto("outbox_task")
      .values({
        operation: "refresh_snapshot",
        system_id: systemId,
        idempotency_key: "own-task-status-test",
        status: "done",
        attempts: 1,
        result: JSON.stringify({ groups: 3 }),
        requested_by: String(requesterActor.kind === "user" ? requesterActor.personId : 0),
        finished_at: new Date("2026-08-01T10:05:00.000Z"),
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    const byRequester = await getTaskStatus(tdb.appDb, requesterActor, Number(ownTask.id));
    expect(byRequester.status).toBe("done");
    expect(byRequester.result).toEqual({ groups: 3 });

    const byAdmin = await getTaskStatus(tdb.appDb, adminActor, Number(ownTask.id));
    expect(byAdmin.status).toBe("done");

    await expect(getTaskStatus(tdb.appDb, otherUserActor, Number(ownTask.id))).rejects.toThrow(
      AppError,
    );
    await expect(
      getTaskStatus(tdb.appDb, otherUserActor, Number(ownTask.id)),
    ).rejects.toMatchObject({ code: "forbidden" });

    await expect(getTaskStatus(tdb.appDb, null, Number(ownTask.id))).rejects.toMatchObject({
      code: "unauthenticated",
    });

    await expect(getTaskStatus(tdb.appDb, adminActor, 999_999)).rejects.toMatchObject({
      code: "not_found",
    });

    const systemTask = await tdb.appDb
      .insertInto("outbox_task")
      .values({
        operation: "check_connection",
        system_id: systemId,
        idempotency_key: "system-task-failed-test",
        status: "failed",
        attempts: 2,
        last_error: "Sensitive technical connection failure message",
        requested_by: null,
        finished_at: new Date("2026-08-01T10:06:00.000Z"),
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    // Regular user cannot read system-triggered tasks
    await expect(
      getTaskStatus(tdb.appDb, requesterActor, Number(systemTask.id)),
    ).rejects.toMatchObject({ code: "forbidden" });

    // Admin sees closed reason code rather than raw technical text
    const failedView = await getTaskStatus(tdb.appDb, adminActor, Number(systemTask.id));
    expect(failedView.status).toBe("failed");
    expect(failedView.error).toBe("unknown");
  });

  it("persists failure reason atomically with outbox_task failed transition for retryable and permanent errors", async () => {
    let mode: "retryable-no-code" | "permanent-denied" = "retryable-no-code";
    const registry = createOutboxRegistry().register("check_connection", {
      execute: async () => {
        if (mode === "retryable-no-code") {
          throw new TaskError("retryable", "Transient socket hangup");
        }
        throw new TaskError("permanent", "403 Forbidden from IdP", { code: "system_denied" });
      },
    });

    const workerBoss = createWorkerBoss(tdb.appUrl);
    const runner = createWorkerRunner({
      db: tdb.appDb,
      boss: workerBoss,
      clock: new ManualClock("2026-08-01T11:00:00.000Z"),
      registry,
      pollingIntervalSeconds: 0.5,
    });

    const waitForFailed = async (taskId: number): Promise<void> => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const row = await tdb.appDb
          .selectFrom("outbox_task")
          .select(["status"])
          .where("id", "=", String(taskId))
          .executeTakeFirstOrThrow();
        if (row.status === "failed") {
          return;
        }
        await Bun.sleep(1);
      }
      throw new Error(`Timed out waiting for task ${taskId} to fail`);
    };

    try {
      await tdb.ownerDb
        .insertInto("target_system")
        .values({
          code: "task-sys-fail",
          name: "Task Fail System",
          connector_type: "keycloak",
          mark: 0,
        })
        .execute();

      await runner.start();
      mode = "retryable-no-code";
      const retryAccepted = await requestSystemCheck(
        tdb.appDb,
        apiBoss,
        adminActor,
        "task-sys-fail",
        {
          retryLimit: 0,
        },
      );
      await waitForFailed(retryAccepted.taskId);
      const immediateRetry = await getTaskStatus(tdb.appDb, adminActor, retryAccepted.taskId);
      expect(immediateRetry.status).toBe("failed");
      expect(immediateRetry.error).toBe("system_unavailable");
      expect(immediateRetry.result).toBeUndefined();

      await sql`DELETE FROM pgboss.job WHERE data->>'taskId' = ${String(retryAccepted.taskId)}`.execute(
        tdb.ownerDb,
      );
      const afterPurgeRetry = await getTaskStatus(tdb.appDb, adminActor, retryAccepted.taskId);
      expect(afterPurgeRetry.error).toBe("system_unavailable");

      mode = "permanent-denied";
      const permAccepted = await requestSystemCheck(
        tdb.appDb,
        apiBoss,
        adminActor,
        "task-sys-fail",
        {
          retryLimit: 2,
        },
      );
      await waitForFailed(permAccepted.taskId);
      const immediatePerm = await getTaskStatus(tdb.appDb, adminActor, permAccepted.taskId);
      expect(immediatePerm.status).toBe("failed");
      expect(immediatePerm.error).toBe("system_denied");
      expect(immediatePerm.result).toBeUndefined();

      await sql`DELETE FROM pgboss.job WHERE data->>'taskId' = ${String(permAccepted.taskId)}`.execute(
        tdb.ownerDb,
      );
      const afterPurgePerm = await getTaskStatus(tdb.appDb, adminActor, permAccepted.taskId);
      expect(afterPurgePerm.error).toBe("system_denied");
    } finally {
      await runner.stop();
    }
  }, 30_000);
});
