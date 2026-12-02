import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SystemConfig } from "@dopusk/config";
import type { Kysely } from "kysely";
import { type MigrationResult, Migrator } from "kysely/migration";
import { TSFileMigrationProvider } from "kysely-ctl";
import { migratePgBoss } from "./pgboss";
import type { DopuskDatabase } from "./pool";
import { grantAppRolePrivileges } from "./roles";
import { syncTargetSystems } from "./sync-systems";

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "migrations");
const TS_MIGRATION_RE = /\.(?:ts|mts|cts)$/;
const DECLARATION_RE = /\.d\.(?:ts|mts|cts)$/;

export function listMigrationNames(migrationFolder = MIGRATIONS_DIR): string[] {
  return readdirSync(migrationFolder, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() && TS_MIGRATION_RE.test(entry.name) && !DECLARATION_RE.test(entry.name),
    )
    .map((entry) => entry.name.replace(TS_MIGRATION_RE, ""))
    .sort();
}

export const MIGRATION_NAMES: readonly string[] = Object.freeze(listMigrationNames());

export async function migrateToLatest<T>(db: Kysely<T>): Promise<MigrationResult[]> {
  const migrator = new Migrator({
    db,
    provider: new TSFileMigrationProvider({
      migrationFolder: MIGRATIONS_DIR,
    }),
  });

  const { error, results } = await migrator.migrateToLatest();
  if (error) {
    throw error instanceof Error ? error : new Error(String(error));
  }

  return results ?? [];
}

export interface MigrateDatabaseOptions {
  connectionString?: string;
  queues?: readonly string[];
}

export async function migrateDatabase(
  db: DopuskDatabase,
  systems: readonly SystemConfig[],
  options: MigrateDatabaseOptions = {},
): Promise<MigrationResult[]> {
  const results = await migrateToLatest(db);
  if (options.connectionString) {
    await migratePgBoss(options.connectionString, options.queues);
  }
  await grantAppRolePrivileges(db);
  await syncTargetSystems(db, systems);
  return results;
}
