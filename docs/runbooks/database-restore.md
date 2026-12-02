# Restoring the database from a backup

## Symptoms

- PostgreSQL must be restored from a backup copy after data loss, corruption, or an unintended change.

Never start `worker` directly against a restored backup without lowering reconciliation and inspecting queued jobs and expired grants first: `worker` would execute stale grants/revocations from the backup, revoke grants that were extended after the backup timestamp, and (`enforce` mode) restore access to people who were offboarded after the backup was taken.

## Steps

### 1. Lower reconciliation to `observe` and stop `worker`

In your installation Helm values (see [Installing dopusk](../INSTALL.md#operations)), set:

```yaml
reconcileCeiling: "observe"

worker:
  replicas: 0
```

`reconcileCeiling: "observe"` sets `DOPUSK_RECONCILE_CEILING=observe` in `api` and `worker`, dropping every system's effective reconciliation ceiling to at most `observe`.

Apply the values (or scale `worker` directly before restoring and verify the `ConfigMap` has `DOPUSK_RECONCILE_CEILING=observe`):

```sh
kubectl -n dopusk scale deploy/dopusk-worker --replicas=0
```

Restore the PostgreSQL database from the chosen backup, then start or verify `api` is running against the restored copy:

```sh
kubectl -n dopusk rollout status deploy/dopusk-api
curl -fsS https://dopusk.example.com/readyz
```

Confirm the panel displays the banner: `Reconciliation is limited: all systems are in observe mode`.

### 2. Inspect unfinished jobs (`outbox_task` in `queued`)

Run this query against the restored PostgreSQL database before starting `worker`:

```sql
SELECT
  t.id,
  t.operation,
  t.created_at,
  t.attempts,
  t.idempotency_key,
  t.grant_id,
  t.person_id,
  t.system_id,
  t.entitlement_id,
  t.last_error
FROM outbox_task t
WHERE t.status = 'queued'
ORDER BY t.id;
```

Decide for each queued job whether it should execute when `worker` starts:

- Keep jobs that must still be applied (for example, pending revocations or offboardings that never happened).
- Skip obsolete jobs (for example, old `sync_grant` or `ensure_account` tasks from before the backup that were already superseded or should not replay) by marking them `failed` before starting `worker`:

```sql
BEGIN;

WITH skipped AS (
  UPDATE outbox_task
  SET status = 'failed',
      last_error = 'skipped after backup restore',
      finished_at = now()
  WHERE status = 'queued'
    AND id IN (<task_ids>)
  RETURNING id, operation, grant_id
),
failed_grants AS (
  UPDATE access_grant g
  SET status = 'failed'
  WHERE g.status = 'pending'
    AND EXISTS (
      SELECT 1 FROM skipped s
      WHERE s.operation = 'sync_grant'
        AND s.grant_id = g.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM outbox_task t
      WHERE t.operation = 'sync_grant'
        AND t.grant_id = g.id
        AND t.status = 'queued'
        AND t.id NOT IN (SELECT id FROM skipped)
    )
  RETURNING g.request_item_id
),
failed_items AS (
  UPDATE request_item ri
  SET status = 'failed'
  WHERE ri.status = 'approved'
    AND ri.id IN (
      SELECT fg.request_item_id FROM failed_grants fg
      WHERE fg.request_item_id IS NOT NULL
    )
  RETURNING ri.id, ri.request_id
)
UPDATE request r
SET status = CASE
      WHEN EXISTS (
        SELECT 1 FROM request_item i
        WHERE i.request_id = r.id AND i.status = 'pending'
      ) THEN 'pending'
      WHEN EXISTS (
        SELECT 1 FROM request_item i
        WHERE i.request_id = r.id AND i.status = 'approved'
          AND i.id NOT IN (SELECT id FROM failed_items)
      ) THEN 'in_progress'
      ELSE 'failed'
    END,
    closed_at = NULL
WHERE r.id IN (SELECT DISTINCT request_id FROM failed_items)
  AND r.kind <> 'offboarding';

COMMIT;
```

If you skip a `sync_grant` task for a `pending` grant (and no other `queued` `sync_grant` task exists for it), the transaction above also moves the grant, its `request_item`, and (when no `pending` or `approved` items remain) the parent `request` to `failed`, so you can open the request in the panel afterwards and click **Retry** or **Close item**. If you skip a `sync_grant` task for a `revoking` or `active` grant, its status stays `revoking` or `active` (**Retry** and **Close item** in the request view apply only to `failed` grants); inspect those grants in **People** and **Reconciliation -> Drift** after starting `worker`.

### 3. Inspect grants past their expiry

Run this query to list grants whose `expires_at` is already in the past relative to `now()` on the restored copy:

```sql
SELECT
  g.id AS grant_id,
  p.login,
  p.status AS person_status,
  s.code AS system_code,
  e.code AS entitlement_code,
  g.status AS grant_status,
  g.expires_at
FROM access_grant g
JOIN person p ON p.id = g.person_id
JOIN entitlement e ON e.id = g.entitlement_id
JOIN target_system s ON s.id = e.system_id
WHERE g.status IN ('active', 'revoking')
  AND g.expires_at IS NOT NULL
  AND g.expires_at <= now()
ORDER BY g.expires_at, g.id;
```

Decide which grants genuinely expired and which were extended after the backup timestamp:

- Once `worker` starts, its expiry schedule (`lifecycle.expiryEvery`, default `5m`) transitions `active` grants with `expires_at <= now()` to `revoking` and revokes them in target systems.
- If any listed grant was extended after the backup timestamp, note it so you can re-request or re-grant it after checking drift (or update `access_grant.expires_at` to the new future timestamp in PostgreSQL before `worker` starts if the grant is still `active` and the extension request is absent from the copy).
- Also identify any people who were offboarded after the backup timestamp and offboard them again in **People** (`Offboard person`) before enabling `enforce`.

### 4. Start `worker` in `observe` mode and review drift

Set `worker.replicas: 1` while keeping `reconcileCeiling: "observe"`:

```sh
kubectl -n dopusk scale deploy/dopusk-worker --replicas=1
kubectl -n dopusk rollout status deploy/dopusk-worker
```

Open **Systems** and run **Refresh snapshot** (or wait for `snapshot.interval`), then open **Reconciliation -> Drift**:

- **Extra access** (`extra`): people who received valid access after the backup -> click **Accept** to create an imported access record, or **Enforce** to remove unwanted access.
- **Missing access** (`missing`): grants revoked after the backup -> revoke them in dopusk on the person or resource card (or **Grant again** if the access should exist).

### 5. Remove the emergency override

Once all open drift is reviewed and post-backup offboardings/extensions are reconciled, remove `reconcileCeiling: "observe"` from Helm values (leaving `reconcileCeiling` empty / `DOPUSK_RECONCILE_CEILING` unset) and deploy:

```sh
kubectl -n dopusk rollout status deploy/dopusk-api deploy/dopusk-worker
```

## Expected result

- `api` and `worker` are `Ready` and `/readyz` returns `200`.
- Obsolete queued tasks did not execute unintended mutations in Keycloak or GitLab.
- Grants extended or revoked after the backup and post-backup offboardings are reconciled.
- `DOPUSK_RECONCILE_CEILING` is unset and per-system `systems[].reconcileCeiling` settings are active again.
