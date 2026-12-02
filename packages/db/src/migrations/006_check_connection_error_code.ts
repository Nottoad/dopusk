import { type Kysely, sql } from "kysely";

export async function up<T>(db: Kysely<T>): Promise<void> {
  // A finished check keeps codes only: the outcome, the permission list in code form, and no
  // free-text warnings. Permission names of older checks are mapped onto the same codes.
  await sql`
    UPDATE outbox_task
    SET result = (COALESCE(result, '{}'::jsonb) - 'warnings') || jsonb_build_object(
      'ok',
      CASE
        WHEN result->>'ok' IN ('true', 'false') THEN (result->>'ok')::boolean
        ELSE result->>'reachable' = 'true'
          AND COALESCE(result->'missingPermissions' = '[]'::jsonb, true)
      END,
      'warnings',
      '[]'::jsonb,
      'missingPermissions',
      COALESCE((
        SELECT jsonb_agg(mapped.code)
        FROM jsonb_array_elements_text(
          CASE
            WHEN jsonb_typeof(result->'missingPermissions') = 'array' THEN result->'missingPermissions'
            ELSE '[]'::jsonb
          END
        ) AS entry(value),
        LATERAL (SELECT replace(replace(entry.value, ':', '_'), '-', '_') AS code) AS mapped
        WHERE mapped.code IN (
          'authentication', 'api', 'admin_mode', 'admin',
          'realm_view', 'groups_view', 'groups_view_members', 'groups_manage_memberships',
          'roles_view', 'clients_view', 'users_view'
        )
      ), '[]'::jsonb)
    )
    WHERE operation = 'check_connection' AND status = 'done'
  `.execute(db);

  // A finished check that did not pass gets the reason its own result implies: missing
  // permissions are a denial, anything else is an unavailable system.
  await sql`
    UPDATE outbox_task
    SET result = result || jsonb_build_object(
      'error',
      jsonb_build_object(
        'code',
        CASE
          WHEN jsonb_array_length(result->'missingPermissions') > 0 THEN 'system_denied'
          ELSE 'system_unavailable'
        END
      )
    )
    WHERE operation = 'check_connection'
      AND status = 'done'
      AND (result->>'ok')::boolean IS FALSE
      AND NOT COALESCE(result ? 'error', false)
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
