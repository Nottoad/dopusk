import { type Kysely, sql } from "kysely";

async function renameLevel<T>(db: Kysely<T>, from: string, to: string): Promise<void> {
  await sql`
    UPDATE entitlement AS e
    SET external_ref = (e.external_ref - ${from}::text)
      || jsonb_build_object(${to}::text, e.external_ref -> ${from}::text)
    FROM target_system AS s
    WHERE s.id = e.system_id
      AND s.connector_type = 'gitlab'
      AND jsonb_typeof(e.external_ref) = 'object'
      AND e.external_ref ? ${from}::text
  `.execute(db);
}

export async function up<T>(db: Kysely<T>): Promise<void> {
  await renameLevel(db, "accessLevel", "level");
}

export async function down<T>(db: Kysely<T>): Promise<void> {
  await renameLevel(db, "level", "accessLevel");
}
