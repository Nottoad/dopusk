import { getAppLogger } from "@dopusk/observability";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { DB } from "./generated";

export interface ServicePoolOptions {
  connectionString: string;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  onIdleError?: (error: Error) => void;
}

export function createServicePool(options: ServicePoolOptions): Pool {
  const pool = new Pool({
    connectionString: options.connectionString,
    max: options.max,
    idleTimeoutMillis: options.idleTimeoutMillis,
    connectionTimeoutMillis: options.connectionTimeoutMillis,
  });
  const onIdleError =
    options.onIdleError ??
    ((error: Error) => getAppLogger("db").error("PostgreSQL pool idle client error", error));
  pool.on("error", onIdleError);
  return pool;
}

export type DopuskDatabase = Kysely<DB>;

export function createKysely(pool: Pool): DopuskDatabase {
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool }),
  });
}
