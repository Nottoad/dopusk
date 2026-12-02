import { type Kysely, sql } from "kysely";

export async function up<T>(db: Kysely<T>): Promise<void> {
  await sql`ALTER TABLE entitlement ADD COLUMN details text CHECK (char_length(details) <= 4000)`.execute(
    db,
  );
}

export async function down<T>(db: Kysely<T>): Promise<void> {
  await sql`ALTER TABLE entitlement DROP COLUMN details`.execute(db);
}
