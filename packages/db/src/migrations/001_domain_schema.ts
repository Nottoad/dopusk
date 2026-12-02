import { type Kysely, sql } from "kysely";

export async function up<T>(db: Kysely<T>): Promise<void> {
  await sql`
    CREATE TABLE person (
      id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      login        text NOT NULL UNIQUE,
      full_name    text NOT NULL,
      email        text,
      title        text,
      team         text,
      kind         text NOT NULL DEFAULT 'employee'
        CHECK (kind IN ('employee', 'guest', 'legacy', 'service')),
      status       text NOT NULL DEFAULT 'active'
        CHECK (status IN ('pending', 'active', 'disabled')),
      created_at   timestamptz NOT NULL DEFAULT now(),
      disabled_at  timestamptz,
      CHECK ((status = 'disabled') = (disabled_at IS NOT NULL))
    )
  `.execute(db);

  await sql`
    CREATE UNIQUE INDEX person_email_uq
      ON person (lower(email))
      WHERE email IS NOT NULL AND kind IN ('employee', 'guest')
  `.execute(db);

  await sql`
    CREATE TABLE target_system (
      id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      code            text NOT NULL UNIQUE,
      name            text NOT NULL,
      connector_type  text NOT NULL,
      mark            smallint NOT NULL CHECK (mark BETWEEN 0 AND 11),
      icon            bytea CHECK (octet_length(icon) <= 65536),
      icon_type       text CHECK (icon_type IN ('image/png', 'image/x-icon')),
      icon_at         timestamptz,
      CHECK (num_nonnulls(icon, icon_type, icon_at) IN (0, 3))
    )
  `.execute(db);

  await sql`
    CREATE TABLE external_account (
      id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      system_id          bigint NOT NULL REFERENCES target_system (id),
      external_id        text NOT NULL,
      login              text,
      person_id          bigint REFERENCES person (id),
      created_by_dopusk  boolean NOT NULL DEFAULT false,
      created_at         timestamptz NOT NULL DEFAULT now(),
      disabled_at        timestamptz,
      UNIQUE (system_id, external_id)
    )
  `.execute(db);

  await sql`
    CREATE UNIQUE INDEX external_account_person_uq
      ON external_account (system_id, person_id)
      WHERE person_id IS NOT NULL
  `.execute(db);

  await sql`
    CREATE TABLE entitlement (
      id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      system_id           bigint NOT NULL REFERENCES target_system (id),
      code                text NOT NULL,
      name                text NOT NULL,
      description         text,
      external_ref        jsonb NOT NULL CHECK (external_ref ? 'object'),
      approval_class      text NOT NULL DEFAULT 'standard'
        CHECK (approval_class IN ('standard', 'privileged')),
      term_policy         text NOT NULL DEFAULT 'class'
        CHECK (term_policy IN ('class', 'fixed', 'perpetual')),
      default_term_days   integer,
      max_term_days       integer,
      approvals_required  smallint CHECK (approvals_required IN (1, 2)),
      is_requestable      boolean NOT NULL DEFAULT true,
      reconcile_mode      text NOT NULL DEFAULT 'observe'
        CHECK (reconcile_mode IN ('off', 'observe', 'enforce')),
      revision            integer NOT NULL DEFAULT 1,
      retired_at          timestamptz,
      UNIQUE (system_id, code),
      CHECK ((term_policy = 'fixed') = (default_term_days IS NOT NULL AND max_term_days IS NOT NULL)),
      CHECK (default_term_days IS NULL OR (default_term_days > 0 AND default_term_days <= max_term_days))
    )
  `.execute(db);

  await sql`
    CREATE UNIQUE INDEX entitlement_object_uq
      ON entitlement (system_id, (external_ref ->> 'object'))
  `.execute(db);

  await sql`
    CREATE TABLE system_owner (
      system_id    bigint NOT NULL REFERENCES target_system (id) ON DELETE CASCADE,
      person_id    bigint NOT NULL REFERENCES person (id),
      assigned_at  timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (system_id, person_id)
    )
  `.execute(db);

  await sql`
    CREATE TABLE entitlement_owner (
      entitlement_id  bigint NOT NULL REFERENCES entitlement (id) ON DELETE CASCADE,
      person_id       bigint NOT NULL REFERENCES person (id),
      assigned_at     timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (entitlement_id, person_id)
    )
  `.execute(db);

  await sql`
    CREATE TABLE request (
      id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      kind            text NOT NULL DEFAULT 'access'
        CHECK (kind IN ('access', 'onboarding', 'offboarding')),
      author_id       bigint NOT NULL REFERENCES person (id),
      beneficiary_id  bigint NOT NULL REFERENCES person (id),
      justification   text NOT NULL,
      status          text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'in_progress', 'completed', 'rejected', 'cancelled', 'failed')),
      created_at      timestamptz NOT NULL DEFAULT now(),
      closed_at       timestamptz
    )
  `.execute(db);

  await sql`
    CREATE INDEX request_beneficiary_idx ON request (beneficiary_id, created_at DESC)
  `.execute(db);

  await sql`
    CREATE TABLE request_item (
      id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      request_id       bigint NOT NULL REFERENCES request (id) ON DELETE CASCADE,
      entitlement_id   bigint NOT NULL REFERENCES entitlement (id),
      kind             text NOT NULL DEFAULT 'grant'
        CHECK (kind IN ('grant', 'extension')),
      grant_id         bigint,
      requested_until  timestamptz,
      status           text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'provisioned', 'failed')),
      cancel_reason    text
        CHECK (cancel_reason IN (
          'author_cancelled', 'retired', 'auto_cancel_timeout',
          'offboarding', 'term_passed', 'already_granted', 'grant_revoked'
        )),
      UNIQUE (request_id, entitlement_id),
      CHECK ((status = 'cancelled') = (cancel_reason IS NOT NULL)),
      CHECK ((kind = 'extension') = (grant_id IS NOT NULL))
    )
  `.execute(db);

  await sql`
    CREATE INDEX request_item_pending_idx
      ON request_item (entitlement_id)
      WHERE status = 'pending'
  `.execute(db);

  await sql`
    CREATE TABLE approval (
      id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      request_item_id  bigint NOT NULL REFERENCES request_item (id) ON DELETE CASCADE,
      step             smallint NOT NULL DEFAULT 1 CHECK (step IN (1, 2)),
      approver_id      bigint NOT NULL REFERENCES person (id),
      decision         text NOT NULL CHECK (decision IN ('approved', 'rejected')),
      comment          text,
      decided_at       timestamptz NOT NULL DEFAULT now(),
      UNIQUE (request_item_id, step),
      UNIQUE (request_item_id, approver_id)
    )
  `.execute(db);

  await sql`
    CREATE TABLE access_grant (
      id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      person_id        bigint NOT NULL REFERENCES person (id),
      entitlement_id   bigint NOT NULL REFERENCES entitlement (id),
      request_item_id  bigint UNIQUE REFERENCES request_item (id),
      origin           text NOT NULL CHECK (origin IN ('request', 'import', 'bootstrap')),
      status           text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'revoking', 'revoked', 'failed')),
      valid_from       timestamptz NOT NULL DEFAULT now(),
      expires_at       timestamptz,
      revoked_at       timestamptz,
      revoke_reason    text
        CHECK (revoke_reason IN ('expired', 'manual', 'given_up', 'offboarding')),
      CHECK (expires_at IS NULL OR expires_at > valid_from),
      CHECK ((status = 'revoked') = (revoked_at IS NOT NULL)),
      CHECK ((origin = 'request') = (request_item_id IS NOT NULL)),
      UNIQUE (id, entitlement_id)
    )
  `.execute(db);

  await sql`
    ALTER TABLE request_item
      ADD CONSTRAINT request_item_grant_fk
      FOREIGN KEY (grant_id, entitlement_id)
      REFERENCES access_grant (id, entitlement_id)
  `.execute(db);

  await sql`
    CREATE INDEX request_item_grant_idx
      ON request_item (grant_id)
      WHERE grant_id IS NOT NULL
  `.execute(db);

  await sql`
    CREATE UNIQUE INDEX access_grant_open_uq
      ON access_grant (person_id, entitlement_id)
      WHERE status IN ('pending', 'active', 'revoking')
  `.execute(db);

  await sql`
    CREATE INDEX access_grant_expiry_idx
      ON access_grant (expires_at)
      WHERE status = 'active' AND expires_at IS NOT NULL
  `.execute(db);

  await sql`
    CREATE INDEX access_grant_entitlement_idx
      ON access_grant (entitlement_id)
      WHERE status = 'active'
  `.execute(db);

  await sql`
    CREATE TABLE external_object (
      id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      system_id           bigint NOT NULL REFERENCES target_system (id),
      kind                text NOT NULL
        CHECK (kind IN ('group', 'role', 'account', 'membership')),
      external_id         text NOT NULL,
      parent_external_id  text NOT NULL DEFAULT '',
      name                text,
      attrs               jsonb NOT NULL DEFAULT '{}',
      seen_at             timestamptz NOT NULL DEFAULT now(),
      UNIQUE (system_id, kind, parent_external_id, external_id)
    )
  `.execute(db);

  await sql`
    CREATE TABLE reconcile_run (
      id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      system_id             bigint NOT NULL REFERENCES target_system (id),
      started_at            timestamptz NOT NULL DEFAULT now(),
      finished_at           timestamptz,
      status                text NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'done', 'failed')),
      ceiling               text NOT NULL
        CHECK (ceiling IN ('off', 'observe', 'enforce')),
      entitlements_checked  integer NOT NULL DEFAULT 0,
      extra_found           integer NOT NULL DEFAULT 0,
      missing_found         integer NOT NULL DEFAULT 0,
      enforced              integer NOT NULL DEFAULT 0,
      error                 text
    )
  `.execute(db);

  await sql`
    CREATE INDEX reconcile_run_system_idx ON reconcile_run (system_id, started_at DESC)
  `.execute(db);

  await sql`
    CREATE TABLE drift_event (
      id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      run_id               bigint NOT NULL REFERENCES reconcile_run (id),
      entitlement_id       bigint NOT NULL REFERENCES entitlement (id),
      kind                 text NOT NULL CHECK (kind IN ('extra', 'missing')),
      external_account_id  bigint REFERENCES external_account (id),
      grant_id             bigint REFERENCES access_grant (id),
      detected_at          timestamptz NOT NULL DEFAULT now(),
      resolved_at          timestamptz,
      resolution           text
        CHECK (resolution IN ('enforced', 'accepted', 'disappeared')),
      details              jsonb NOT NULL DEFAULT '{}',
      last_error           text,
      CHECK ((kind = 'extra' AND external_account_id IS NOT NULL AND grant_id IS NULL)
          OR (kind = 'missing' AND grant_id IS NOT NULL)),
      CHECK ((resolved_at IS NULL) = (resolution IS NULL)),
      CHECK (resolution IS DISTINCT FROM 'accepted' OR kind = 'extra')
    )
  `.execute(db);

  await sql`
    CREATE UNIQUE INDEX drift_event_open_extra_uq
      ON drift_event (entitlement_id, external_account_id)
      WHERE resolved_at IS NULL AND kind = 'extra'
  `.execute(db);

  await sql`
    CREATE UNIQUE INDEX drift_event_open_missing_uq
      ON drift_event (grant_id)
      WHERE resolved_at IS NULL AND kind = 'missing'
  `.execute(db);

  await sql`
    CREATE TABLE setting (
      key         text PRIMARY KEY,
      value       jsonb NOT NULL,
      revision    integer NOT NULL DEFAULT 1,
      updated_at  timestamptz NOT NULL DEFAULT now(),
      updated_by  bigint REFERENCES person (id)
    )
  `.execute(db);

  await sql`
    CREATE TABLE notification (
      id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      event         text NOT NULL,
      recipient_id  bigint REFERENCES person (id),
      channel       text NOT NULL,
      dedupe_key    text NOT NULL UNIQUE,
      payload       jsonb NOT NULL DEFAULT '{}',
      status        text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sent', 'failed')),
      created_at    timestamptz NOT NULL DEFAULT now(),
      sent_at       timestamptz
    )
  `.execute(db);

  await sql`
    CREATE TABLE outbox_task (
      id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      operation        text NOT NULL CHECK (operation IN (
        'sync_grant', 'ensure_account', 'disable_account', 'apply_entitlement',
        'refresh_snapshot', 'check_connection', 'notify', 'resolve_drift'
      )),
      grant_id         bigint REFERENCES access_grant (id),
      person_id        bigint REFERENCES person (id),
      system_id        bigint REFERENCES target_system (id),
      entitlement_id   bigint REFERENCES entitlement (id),
      notification_id  bigint REFERENCES notification (id),
      drift_event_id   bigint REFERENCES drift_event (id),
      payload          jsonb NOT NULL DEFAULT '{}',
      idempotency_key  text NOT NULL,
      status           text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'done', 'failed')),
      attempts         integer NOT NULL DEFAULT 0,
      last_error       text,
      result           jsonb,
      requested_by     bigint REFERENCES person (id),
      created_at       timestamptz NOT NULL DEFAULT now(),
      finished_at      timestamptz,
      CHECK (
        (operation = 'sync_grant'
          AND num_nonnulls(grant_id) = 1
          AND num_nonnulls(person_id, system_id, entitlement_id, notification_id, drift_event_id) = 0)
        OR (operation IN ('ensure_account', 'disable_account')
          AND num_nonnulls(person_id, system_id) = 2
          AND num_nonnulls(grant_id, entitlement_id, notification_id, drift_event_id) = 0)
        OR (operation = 'apply_entitlement'
          AND num_nonnulls(entitlement_id) = 1
          AND num_nonnulls(grant_id, person_id, system_id, notification_id, drift_event_id) = 0)
        OR (operation IN ('refresh_snapshot', 'check_connection')
          AND num_nonnulls(system_id) = 1
          AND num_nonnulls(grant_id, person_id, entitlement_id, notification_id, drift_event_id) = 0)
        OR (operation = 'notify'
          AND num_nonnulls(notification_id) = 1
          AND num_nonnulls(grant_id, person_id, system_id, entitlement_id, drift_event_id) = 0)
        OR (operation = 'resolve_drift'
          AND num_nonnulls(drift_event_id) = 1
          AND num_nonnulls(grant_id, person_id, system_id, entitlement_id, notification_id) = 0)
      )
    )
  `.execute(db);

  await sql`
    CREATE UNIQUE INDEX outbox_task_idempotency_uq
      ON outbox_task (idempotency_key)
      WHERE status = 'queued'
  `.execute(db);

  await sql`
    CREATE INDEX outbox_task_person_idx
      ON outbox_task (person_id, id DESC)
      WHERE person_id IS NOT NULL
  `.execute(db);

  await sql`
    CREATE INDEX outbox_task_entitlement_idx
      ON outbox_task (entitlement_id, id DESC)
      WHERE entitlement_id IS NOT NULL
  `.execute(db);

  await sql`
    CREATE TABLE audit_event (
      id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      occurred_at     timestamptz NOT NULL DEFAULT now(),
      actor_kind      text NOT NULL CHECK (actor_kind IN ('user', 'system', 'agent')),
      actor_id        bigint,
      actor_login     text NOT NULL,
      action          text NOT NULL,
      object_type     text NOT NULL,
      object_id       bigint,
      correlation_id  uuid,
      details         jsonb NOT NULL DEFAULT '{}'
    )
  `.execute(db);

  await sql`
    CREATE INDEX audit_event_time_idx ON audit_event (occurred_at DESC)
  `.execute(db);

  await sql`
    CREATE INDEX audit_event_object_idx ON audit_event (object_type, object_id)
  `.execute(db);

  await sql`
    CREATE INDEX audit_event_correlation_idx
      ON audit_event (correlation_id)
      WHERE correlation_id IS NOT NULL
  `.execute(db);

  await sql`
    CREATE FUNCTION audit_event_append_only() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'audit_event is append-only';
    END;
    $$
  `.execute(db);

  await sql`
    CREATE TRIGGER audit_event_no_change
      BEFORE UPDATE OR DELETE ON audit_event
      FOR EACH ROW EXECUTE FUNCTION audit_event_append_only()
  `.execute(db);

  await sql`
    CREATE TRIGGER audit_event_no_truncate
      BEFORE TRUNCATE ON audit_event
      FOR EACH STATEMENT EXECUTE FUNCTION audit_event_append_only()
  `.execute(db);
}

export async function down<T>(db: Kysely<T>): Promise<void> {
  await sql`DROP TRIGGER IF EXISTS audit_event_no_truncate ON audit_event`.execute(db);
  await sql`DROP TRIGGER IF EXISTS audit_event_no_change ON audit_event`.execute(db);
  await sql`DROP FUNCTION IF EXISTS audit_event_append_only()`.execute(db);
  await sql`DROP TABLE IF EXISTS audit_event`.execute(db);
  await sql`DROP TABLE IF EXISTS outbox_task`.execute(db);
  await sql`DROP TABLE IF EXISTS notification`.execute(db);
  await sql`DROP TABLE IF EXISTS setting`.execute(db);
  await sql`DROP TABLE IF EXISTS drift_event`.execute(db);
  await sql`DROP TABLE IF EXISTS reconcile_run`.execute(db);
  await sql`DROP TABLE IF EXISTS external_object`.execute(db);
  await sql`ALTER TABLE IF EXISTS request_item DROP CONSTRAINT IF EXISTS request_item_grant_fk`.execute(
    db,
  );
  await sql`DROP TABLE IF EXISTS access_grant`.execute(db);
  await sql`DROP TABLE IF EXISTS approval`.execute(db);
  await sql`DROP TABLE IF EXISTS request_item`.execute(db);
  await sql`DROP TABLE IF EXISTS request`.execute(db);
  await sql`DROP TABLE IF EXISTS entitlement_owner`.execute(db);
  await sql`DROP TABLE IF EXISTS system_owner`.execute(db);
  await sql`DROP TABLE IF EXISTS entitlement`.execute(db);
  await sql`DROP TABLE IF EXISTS external_account`.execute(db);
  await sql`DROP TABLE IF EXISTS target_system`.execute(db);
  await sql`DROP TABLE IF EXISTS person`.execute(db);
}
