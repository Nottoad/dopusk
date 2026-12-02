import { type Kysely, sql } from "kysely";

export async function up<T>(db: Kysely<T>): Promise<void> {
  await sql`ALTER TABLE auth_user ADD COLUMN theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system'))`.execute(
    db,
  );
}

export async function down<T>(db: Kysely<T>): Promise<void> {
  await sql`ALTER TABLE auth_user DROP COLUMN theme`.execute(db);
}
