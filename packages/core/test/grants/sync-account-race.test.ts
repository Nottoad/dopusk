import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { ConnectorPerson, ConnectorSchema } from "@dopusk/connector-kit";
import { FAKE_CONNECTOR_SCHEMA, FakeConnector } from "@dopusk/connector-kit/testing";
import {
  createApiBoss,
  createWorkerBoss,
  type DB,
  type DopuskDatabase,
  grantAppRolePrivileges,
  migratePgBoss,
} from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import type { Transaction } from "kysely";
import type { PgBoss } from "pg-boss";
import { executeSyncGrant, failSyncGrant, type SyncGrantDeps } from "../../src/grants";
import {
  createOutbox,
  createOutboxRegistry,
  createWorkerRunner,
  enqueueOutboxTask,
  type OutboxTaskFor,
} from "../../src/index";
import {
  grantLocksHeldBy,
  type HeldTransaction,
  holdTransaction,
  openNamedDb,
  waitForLockWait,
} from "../locks";

class AccountCreatingConnector extends FakeConnector {
  override describe(): ConnectorSchema<{ object: string }> {
    return { ...FAKE_CONNECTOR_SCHEMA, type: "fake-account", capabilities: ["ensureAccount"] };
  }

  async ensureAccount(person: ConnectorPerson) {
    const externalId = `ext-${person.login}`;
    this.accounts.set(externalId, person.login);
    return { result: "changed" as const, account: { externalId, login: person.login } };
  }
}

// Parks the second transaction started through the returned handle until `gate` opens; sync_grant
// starts its grant transaction first and its ensure_account transaction second.
function parkSecondTransaction(
  db: DopuskDatabase,
  gate: Promise<void>,
  parked: () => void,
): DopuskDatabase {
  let started = 0;
  const bound = <T extends object>(target: T, property: string | symbol): unknown => {
    const value: unknown = Reflect.get(target, property, target);
    return typeof value === "function" ? value.bind(target) : value;
  };
  return new Proxy(db, {
    get(target, property) {
      if (property !== "transaction") {
        return bound(target, property);
      }
      return () => {
        const builder = target.transaction();
        started += 1;
        if (started !== 2) {
          return builder;
        }
        return new Proxy(builder, {
          get(innerTarget, innerProperty) {
            if (innerProperty !== "execute") {
              return bound(innerTarget, innerProperty);
            }
            return async (callback: Parameters<typeof innerTarget.execute>[0]) => {
              parked();
              await gate;
              return innerTarget.execute(callback);
            };
          },
        });
      };
    },
  });
}

describe("sync_grant enqueues ensure_account for a missing account", () => {
  let tdb: TestDatabase;
  let boss: PgBoss;
  const clock = new ManualClock("2026-08-01T10:00:00.000Z");
  let systemId: string;
  let entitlementId: string;
  let adminPersonId: string;

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
    boss = createApiBoss(tdb.appUrl);
    boss.on("error", () => {});
    await boss.start();

    adminPersonId = await createPerson("race.admin");
    const system = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "fake-sys", name: "Fake System", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    systemId = system.id;
    const entitlement = await tdb.ownerDb
      .insertInto("entitlement")
      .values({
        system_id: systemId,
        code: "alpha-access",
        name: "Alpha Access",
        external_ref: JSON.stringify({ object: "/alpha" }),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    entitlementId = entitlement.id;
  }, 60_000);

  afterAll(async () => {
    await boss.stop().catch(() => {});
    await tdb.stop();
  });

  async function createPerson(login: string): Promise<string> {
    const row = await tdb.ownerDb
      .insertInto("person")
      .values({ login, full_name: login, email: `${login}@example.com` })
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  }

  async function seedPendingGrant(personId: string, options: { retryLimit?: number } = {}) {
    return tdb.appDb.transaction().execute(async (trx) => {
      const request = await trx
        .insertInto("request")
        .values({
          kind: "access",
          author_id: adminPersonId,
          beneficiary_id: personId,
          justification: "Need access",
          status: "in_progress",
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const item = await trx
        .insertInto("request_item")
        .values({
          request_id: request.id,
          entitlement_id: entitlementId,
          kind: "grant",
          status: "approved",
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const grant = await trx
        .insertInto("access_grant")
        .values({
          person_id: personId,
          entitlement_id: entitlementId,
          request_item_id: item.id,
          origin: "request",
          status: "pending",
          valid_from: clock.now(),
        })
        .returning(["id", "expires_at"])
        .executeTakeFirstOrThrow();
      const task = await enqueueOutboxTask(trx, boss, {
        operation: "sync_grant",
        grantId: grant.id,
        grantStatus: "pending",
        expiresAt: grant.expires_at,
        requestedBy: adminPersonId,
        ...(options.retryLimit !== undefined ? { retryLimit: options.retryLimit } : {}),
      });
      return { grantId: grant.id, task: task as OutboxTaskFor<"sync_grant"> };
    });
  }

  // What a finished ensure_account leaves behind: the linked account and its done task.
  async function createAccountAsEnsureAccount(trx: Transaction<DB>, personId: string) {
    await trx
      .selectFrom("person")
      .select("id")
      .where("id", "=", personId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    await trx
      .insertInto("external_account")
      .values({
        system_id: systemId,
        external_id: `u-${personId}`,
        login: `u-${personId}`,
        person_id: personId,
      })
      .execute();
    await trx
      .insertInto("outbox_task")
      .values({
        operation: "ensure_account",
        person_id: personId,
        system_id: systemId,
        idempotency_key: `ensure_account:${personId}:${systemId}`,
        status: "done",
        finished_at: clock.now(),
      })
      .execute();
  }

  function ensureAccountTasks(personId: string) {
    return tdb.appDb
      .selectFrom("outbox_task")
      .select("status")
      .where("operation", "=", "ensure_account")
      .where("person_id", "=", personId)
      .orderBy("id")
      .execute();
  }

  function syncDeps(): SyncGrantDeps {
    return {
      reconcileConfig: { systems: [] },
      resolveConnector: () => new AccountCreatingConnector({ groups: { "/alpha": "Alpha" } }),
      outbox: createOutbox({ boss }),
      notify: async () => {},
    };
  }

  function handlerContext(db: DopuskDatabase) {
    return {
      db,
      clock,
      signal: new AbortController().signal,
      attempt: 1,
      retryCount: 0,
      retryLimit: 3,
    };
  }

  it("does not enqueue a second ensure_account when an in-flight one commits while sync_grant waits", async () => {
    const personId = await createPerson("race.inflight");
    const bystanderId = await createPerson("race.bystander");
    const { task } = await seedPendingGrant(personId);
    const syncDb = openNamedDb(tdb.appUrl, "inflight-sync");
    const ensureDb = openNamedDb(tdb.appUrl, "inflight-ensure");
    const holderDb = openNamedDb(tdb.appUrl, "inflight-foreign-holder");
    const waiterDb = openNamedDb(tdb.appUrl, "inflight-foreign-waiter");
    const lockBystander = (trx: Transaction<DB>) =>
      trx
        .selectFrom("person")
        .select("id")
        .where("id", "=", bystanderId)
        .forUpdate()
        .executeTakeFirstOrThrow()
        .then(() => {});

    // An unrelated lock wait in the same database must not pass for sync_grant's.
    const foreignHolder = holdTransaction(holderDb, lockBystander);
    let foreignWaiter: HeldTransaction | undefined;
    // An in-flight ensure_account: it holds the person, has linked the account and finished its
    // task, and has not committed yet.
    const ensure = holdTransaction(ensureDb, (trx) => createAccountAsEnsureAccount(trx, personId));
    let sync: Promise<unknown> | undefined;
    try {
      await foreignHolder.held;
      foreignWaiter = holdTransaction(waiterDb, lockBystander);
      await waitForLockWait({
        observer: tdb.ownerDb,
        waiter: "inflight-foreign-waiter",
        blocker: "inflight-foreign-holder",
        settled: () => false,
      });
      await ensure.held;

      let syncSettled = false;
      sync = executeSyncGrant(handlerContext(syncDb), task, syncDeps()).then(
        () => "resolved",
        (error: unknown) => error,
      );
      void sync.then(() => {
        syncSettled = true;
      });
      const syncWait = await waitForLockWait({
        observer: tdb.ownerDb,
        waiter: "inflight-sync",
        blocker: "inflight-ensure",
        settled: () => syncSettled,
      });
      if (syncWait === "waited") {
        expect(await grantLocksHeldBy(tdb.ownerDb, "inflight-sync")).toEqual([]);
      }
      ensure.release();
      await ensure.done;

      expect(await sync).toMatchObject({ kind: "retryable", code: "account_missing" });
      expect(await ensureAccountTasks(personId)).toEqual([{ status: "done" }]);
    } finally {
      ensure.release();
      foreignHolder.release();
      foreignWaiter?.release();
      await Promise.allSettled([ensure.done, foreignHolder.done, foreignWaiter?.done, sync]);
      await Promise.all([
        syncDb.destroy(),
        ensureDb.destroy(),
        holderDb.destroy(),
        waiterDb.destroy(),
      ]);
    }
  }, 20_000);

  it("does not enqueue a second ensure_account when one finishes between sync_grant's read and its enqueue", async () => {
    const personId = await createPerson("race.window");
    const { task } = await seedPendingGrant(personId);
    let openGate: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    let markParked: () => void = () => {};
    const parked = new Promise<void>((resolve) => {
      markParked = resolve;
    });

    let sync: Promise<unknown> | undefined;
    try {
      sync = executeSyncGrant(
        handlerContext(parkSecondTransaction(tdb.appDb, gate, markParked)),
        task,
        syncDeps(),
      ).then(
        () => "resolved",
        (error: unknown) => error,
      );
      await Promise.race([parked, sync]);
      // sync_grant has read "no account"; a whole ensure_account runs and finishes before it goes on.
      await tdb.appDb.transaction().execute((trx) => createAccountAsEnsureAccount(trx, personId));
      openGate();

      expect(await sync).toMatchObject({ kind: "retryable", code: "account_missing" });
      expect(await ensureAccountTasks(personId)).toEqual([{ status: "done" }]);
    } finally {
      openGate();
      await sync;
    }
  }, 20_000);

  it("enqueues ensure_account on the last attempt while an unrelated transaction holds the person", async () => {
    const personId = await createPerson("race.lastattempt");
    const { grantId, task } = await seedPendingGrant(personId, { retryLimit: 0 });
    // Leaves the runner below no other sync_grant job of this file to execute.
    await tdb.appDb
      .updateTable("outbox_task")
      .set({ status: "done" })
      .where("operation", "=", "sync_grant")
      .where("status", "=", "queued")
      .where("id", "!=", task.id)
      .execute();

    const blockerDb = openNamedDb(tdb.appUrl, "lastattempt-blocker");
    const runnerDb = openNamedDb(tdb.appUrl, "lastattempt-runner");
    const runnerBoss = createWorkerBoss(tdb.appUrl);
    runnerBoss.on("error", () => {});
    const runner = createWorkerRunner({
      db: runnerDb,
      boss: runnerBoss,
      clock,
      registry: createOutboxRegistry().register("sync_grant", {
        execute: async (job, ctx) => {
          await executeSyncGrant(ctx, job, syncDeps());
        },
        onFailure: (trx, job, error, ctx) =>
          failSyncGrant(trx, job, error, { notify: async () => {} }, ctx),
      }),
      pollingIntervalSeconds: 0.5,
      logger: { info: () => {}, error: () => {} },
    });
    const taskStatus = async () =>
      (
        await tdb.appDb
          .selectFrom("outbox_task")
          .select("status")
          .where("id", "=", task.id)
          .executeTakeFirstOrThrow()
      ).status;

    // Holds the person without creating an account, like a concurrent person change.
    const blocker = holdTransaction(blockerDb, async (trx) => {
      await trx
        .selectFrom("person")
        .select("id")
        .where("id", "=", personId)
        .forNoKeyUpdate()
        .executeTakeFirstOrThrow();
    });
    try {
      await blocker.held;
      await runner.start();
      const syncWait = await waitForLockWait({
        observer: tdb.ownerDb,
        waiter: "lastattempt-runner",
        blocker: "lastattempt-blocker",
        settled: async () => (await taskStatus()) !== "queued",
        timeoutMs: 10_000,
      });
      if (syncWait === "waited") {
        expect(await grantLocksHeldBy(tdb.ownerDb, "lastattempt-runner")).toEqual([]);
      }
      blocker.release();
      await blocker.done;

      // The only attempt fails; the failure handler then fails the pending grant.
      const deadline = Date.now() + 10_000;
      let grantStatus = "";
      while (grantStatus !== "failed" && Date.now() < deadline) {
        grantStatus = (
          await tdb.appDb
            .selectFrom("access_grant")
            .select("status")
            .where("id", "=", grantId)
            .executeTakeFirstOrThrow()
        ).status;
        if (grantStatus !== "failed") {
          await Bun.sleep(50);
        }
      }
      expect(grantStatus).toBe("failed");
      expect(await taskStatus()).toBe("failed");
      expect(await ensureAccountTasks(personId)).toEqual([{ status: "queued" }]);
    } finally {
      blocker.release();
      await blocker.done.catch(() => {});
      await runner.stop();
      await Promise.all([blockerDb.destroy(), runnerDb.destroy()]);
    }
  }, 30_000);
});
