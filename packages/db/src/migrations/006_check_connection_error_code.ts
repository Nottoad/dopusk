import { type Kysely, sql } from "kysely";

const ERROR_CODES = [
  "account_missing",
  "group_missing",
  "role_missing",
  "system_denied",
  "protected_account",
  "email_missing",
  "email_mismatch",
  "mail_not_configured",
  "system_unavailable",
  "unknown",
];

export async function up<T>(db: Kysely<T>): Promise<void> {
  const checkedAt = sql`(
    SELECT to_char(candidate.instant AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    FROM (VALUES
      (1, CASE
        WHEN result->>'checkedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$'
          AND pg_input_is_valid(result->>'checkedAt', 'timestamptz')
          THEN (result->>'checkedAt')::timestamptz
      END),
      (2, finished_at),
      (3, created_at),
      (4, transaction_timestamp())
    ) AS candidate(priority, instant)
    WHERE candidate.instant >= TIMESTAMPTZ '0001-01-01 00:00:00+00'
      AND candidate.instant < TIMESTAMPTZ '10000-01-01 00:00:00+00'
    ORDER BY candidate.priority
    LIMIT 1
  )`;

  // A finished check keeps codes only: the outcome, the permission list in code form, and no
  // free-text warnings. Permission names of older checks are mapped onto the same codes.
  await sql`
    UPDATE outbox_task
    SET result = (CASE WHEN jsonb_typeof(result) = 'object' THEN result - 'message' ELSE '{}'::jsonb END)
      || jsonb_build_object(
      'ok',
      CASE
        WHEN jsonb_typeof(result->'ok') = 'boolean' THEN (result->>'ok')::boolean
        ELSE (result->'reachable' = 'true'::jsonb) IS TRUE
          AND CASE
            WHEN jsonb_typeof(result->'missingPermissions') = 'array'
              THEN result->'missingPermissions' = '[]'::jsonb
            ELSE true
          END
      END,
      'checkedAt', ${checkedAt},
      'warnings',
      '[]'::jsonb,
      'missingPermissions',
      COALESCE((
        SELECT jsonb_agg(mapped.code ORDER BY entry.position)
        FROM jsonb_array_elements_text(
          CASE
            WHEN jsonb_typeof(result->'missingPermissions') = 'array' THEN result->'missingPermissions'
            ELSE '[]'::jsonb
          END
        ) WITH ORDINALITY AS entry(value, position),
        LATERAL (
          SELECT CASE entry.value
            WHEN 'groups:manage-membership' THEN 'groups_manage_memberships'
            ELSE replace(replace(entry.value, ':', '_'), '-', '_')
          END AS code
        ) AS mapped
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
      AND (result->'error'->>'code' = ANY(${ERROR_CODES}::text[])) IS NOT TRUE
  `.execute(db);

  await sql`
    UPDATE outbox_task
    SET result = (CASE WHEN jsonb_typeof(result) = 'object' THEN result ELSE '{}'::jsonb END)
      || jsonb_build_object(
      'checkedAt', ${checkedAt},
      'code', CASE
        WHEN result->>'code' = ANY(${ERROR_CODES}::text[]) THEN result->>'code'
        WHEN result->>'kind' = 'retryable' THEN 'system_unavailable'
        ELSE 'unknown'
      END
    )
    WHERE operation = 'check_connection'
      AND status = 'failed'
  `.execute(db);
}

export async function down(): Promise<void> {
  // The previous reader accepts normalized results.
}
