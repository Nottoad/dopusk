import { type Kysely, sql } from "kysely";

export async function up<T>(db: Kysely<T>): Promise<void> {
  // Keycloak 26 hides its version from a service client without view-system, so the connector no
  // longer reports `version_unknown`. The latest stored check is read strictly: a retired code in
  // its warnings would fail the systems list until the next check replaces the record.
  await sql`
    UPDATE outbox_task
    SET result = jsonb_set(
      result,
      '{warnings}',
      COALESCE(
        (
          SELECT jsonb_agg(warning.value ORDER BY warning.ordinal)
          FROM jsonb_array_elements(result->'warnings') WITH ORDINALITY AS warning(value, ordinal)
          WHERE warning.value <> '"version_unknown"'::jsonb
        ),
        '[]'::jsonb
      )
    )
    WHERE operation = 'check_connection'
      AND jsonb_typeof(result) = 'object'
      AND jsonb_typeof(result->'warnings') = 'array'
      AND result->'warnings' @> '["version_unknown"]'::jsonb
  `.execute(db);
}

export async function down(): Promise<void> {
  // The previous reader accepts a check without the code.
}
