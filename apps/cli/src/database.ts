import { ConfigError, type loadConfig } from "@dopusk/config";
import { createKysely, createServicePool, type DopuskDatabase } from "@dopusk/db";

export async function withDatabase<T>(
  config: ReturnType<typeof loadConfig>,
  fn: (db: DopuskDatabase) => Promise<T>,
): Promise<T> {
  const dbUrl = config.secrets.dbUrl;
  if (!dbUrl) {
    throw new ConfigError("Missing required database URL", [
      { path: "db.urlEnv", message: "Missing required database URL" },
    ]);
  }
  const pool = createServicePool({
    connectionString: dbUrl,
    max: config.db.maxConnections,
    // The CLI never configures structured logging; without this the error would be dropped.
    onIdleError: (error) => console.error(`PostgreSQL pool idle client error: ${error.message}`),
  });
  const db = createKysely(pool);
  try {
    return await fn(db);
  } finally {
    await db.destroy();
  }
}
