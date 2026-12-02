import { createKysely, createServicePool, type DB, type DopuskDatabase } from "@dopusk/db";
import { sql, type Transaction } from "kysely";

// Sessions of this pool carry `applicationName`, so a probe can tell which backend waits on which.
export function openNamedDb(
  baseUrl: string,
  applicationName: string,
  options: { lockTimeoutMs?: number } = {},
): DopuskDatabase {
  const url = new URL(baseUrl);
  url.searchParams.set("application_name", applicationName);
  if (options.lockTimeoutMs !== undefined) {
    url.searchParams.set("options", `-c lock_timeout=${options.lockTimeoutMs}`);
  }
  return createKysely(createServicePool({ connectionString: url.toString() }));
}

export interface LockWaitProbe {
  observer: DopuskDatabase;
  waiter: string;
  blocker: string;
  settled: () => boolean | Promise<boolean>;
  timeoutMs?: number;
}

// Returns once a `waiter` backend waits on a lock held by a `blocker` backend, or once the waiting
// side has settled without waiting; fails when neither happens in time.
export async function waitForLockWait(probe: LockWaitProbe): Promise<"waited" | "settled"> {
  const { observer, waiter, blocker, settled, timeoutMs = 5_000 } = probe;
  const deadline = Date.now() + timeoutMs;
  while (!(await settled())) {
    const blocked = await sql<{ pid: number }>`
      SELECT w.pid
      FROM pg_stat_activity w
      JOIN pg_stat_activity b ON b.pid = ANY (pg_blocking_pids(w.pid))
      WHERE w.application_name = ${waiter} AND b.application_name = ${blocker}
    `.execute(observer);
    if (blocked.rows.length > 0) {
      return "waited";
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `${waiter} neither settled nor waited on a lock held by ${blocker} within ${timeoutMs} ms`,
      );
    }
    await Bun.sleep(20);
  }
  return "settled";
}

// Locks that backends named `applicationName` hold on the access_grant table: a row lock taken with
// FOR UPDATE keeps a table-level lock until its transaction ends.
export async function grantLocksHeldBy(
  observer: DopuskDatabase,
  applicationName: string,
): Promise<string[]> {
  const held = await sql<{ mode: string }>`
    SELECT l.mode
    FROM pg_locks l
    JOIN pg_stat_activity a ON a.pid = l.pid
    WHERE a.application_name = ${applicationName}
      AND l.granted
      AND l.relation = 'access_grant'::regclass
  `.execute(observer);
  return held.rows.map((row) => row.mode);
}

export interface HeldTransaction {
  held: Promise<void>;
  release: () => void;
  done: Promise<void>;
}

// Runs `body` in its own transaction and keeps that transaction open until `release`.
export function holdTransaction(
  db: DopuskDatabase,
  body: (trx: Transaction<DB>) => Promise<void>,
): HeldTransaction {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markHeld: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    markHeld = resolve;
  });
  const done = db.transaction().execute(async (trx) => {
    await body(trx);
    markHeld();
    await gate;
  });
  return { held: Promise.race([held, done]), release, done };
}
