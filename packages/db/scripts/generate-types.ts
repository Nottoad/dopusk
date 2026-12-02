import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { PostgresDialect as CodegenPostgresDialect, generate } from "kysely-codegen";
import { createKysely, createServicePool, migrateToLatest } from "../src/index";

const PKG_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_FILE = join(PKG_DIR, "src", "generated.ts");

async function run(): Promise<void> {
  const container = await new PostgreSqlContainer("postgres:18.6").start();
  const pool = createServicePool({ connectionString: container.getConnectionUri() });
  const db = createKysely(pool);

  try {
    await migrateToLatest(db);
    await generate({
      db,
      dialect: new CodegenPostgresDialect(),
      excludePattern: "+(kysely_migration|kysely_migration_lock|pgboss.*)",
      outFile: OUT_FILE,
      typeOnlyImports: true,
    });
    const proc = Bun.spawnSync(["bunx", "biome", "check", "--write", OUT_FILE], {
      cwd: join(PKG_DIR, "../.."),
      stdout: "inherit",
      stderr: "inherit",
    });
    if (proc.exitCode !== 0) {
      throw new Error(`biome check failed on ${OUT_FILE}`);
    }
    console.log(`Generated ${OUT_FILE}`);
  } finally {
    await db.destroy().catch(() => {});
    await container.stop().catch(() => {});
  }
}

await run();
