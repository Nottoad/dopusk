import { type Kysely, sql } from "kysely";

export async function up<T>(db: Kysely<T>): Promise<void> {
  // A check that did not pass gets the code its own result implies: no permissions is a denial,
  // anything else is an unavailable system.
  await sql`
    UPDATE outbox_task
    SET result = COALESCE(result, '{}'::jsonb) || jsonb_build_object(
      'error',
      jsonb_build_object(
        'code',
        CASE WHEN result->>'reachable' = 'true' THEN 'system_denied' ELSE 'system_unavailable' END
      )
    )
    WHERE operation = 'check_connection'
      AND status = 'done'
      AND NOT COALESCE(result ? 'error', false)
      AND NOT (
        (result->>'ok' = 'true') IS TRUE
        OR (
          result->>'ok' IS NULL
          AND result->>'reachable' = 'true'
          AND (result->'missingPermissions' IS NULL OR result->'missingPermissions' = '[]'::jsonb)
        )
      )
  `.execute(db);

  await sql`
    UPDATE outbox_task
    SET result = COALESCE(result, '{}'::jsonb) || jsonb_build_object(
      'code',
      CASE WHEN result->>'kind' = 'retryable' THEN 'system_unavailable' ELSE 'unknown' END
    )
    WHERE operation = 'check_connection'
      AND status = 'failed'
      AND NOT COALESCE(result ? 'code', false)
  `.execute(db);
}

export async function down<T>(db: Kysely<T>): Promise<void> {
  // The previous version derives the same codes from the stored kind and result.
}
