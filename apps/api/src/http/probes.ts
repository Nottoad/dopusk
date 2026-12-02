import { type DopuskDatabase, MIGRATION_NAMES } from "@dopusk/db";
import { sql } from "kysely";

export const REQUIRED_MIGRATIONS = MIGRATION_NAMES;

const DEFAULT_READY_TIMEOUT_MS = 2000;

export async function checkDatabaseReady(
  db: DopuskDatabase,
  timeoutMs = DEFAULT_READY_TIMEOUT_MS,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const queryPromise = sql<{ name: string }>`SELECT name FROM kysely_migration`.execute(db);
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Readiness check timed out")), timeoutMs);
    });

    const result = await Promise.race([queryPromise, timeoutPromise]);
    const applied = new Set(result.rows.map((row) => row.name));
    return (
      REQUIRED_MIGRATIONS.length > 0 &&
      REQUIRED_MIGRATIONS.every((migration) => applied.has(migration))
    );
  } catch {
    return false;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
