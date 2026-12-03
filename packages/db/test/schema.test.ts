import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { fileURLToPath } from "node:url";
import { DB_APP_ROLE } from "@dopusk/config";
import { createTestDatabase, type TestDatabase } from "@dopusk/testing";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { TSFileMigrationProvider } from "kysely-ctl";
import { type Json, MIGRATION_NAMES, migrateToLatest } from "../src/index";

const EXPECTED_TABLES = [
  "access_grant",
  "approval",
  "audit_event",
  "auth_account",
  "auth_session",
  "auth_user",
  "auth_verification",
  "drift_event",
  "entitlement",
  "entitlement_owner",
  "external_account",
  "external_object",
  "notification",
  "outbox_task",
  "person",
  "reconcile_run",
  "request",
  "request_item",
  "setting",
  "system_owner",
  "target_system",
];

describe("connection check result migration", () => {
  let tdb: TestDatabase;

  const returnToPreviousMigration = async () => {
    const migrator = new Migrator({
      db: tdb.ownerDb,
      provider: new TSFileMigrationProvider({
        migrationFolder: fileURLToPath(new URL("../src/migrations", import.meta.url)),
      }),
    });
    const { error } = await migrator.migrateTo("005_entitlement_details");
    if (error) throw error;
  };

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await returnToPreviousMigration();

    const system = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "legacy", name: "Legacy System", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    const checks: [string, "done" | "failed" | "queued", Json | null][] = [
      ["done-sql-null", "done", null],
      ["done-object", "done", "{}"],
      ["done-no-code", "done", '{"ok":false,"error":{}}'],
      ["done-invalid-code", "done", '{"ok":false,"error":{"code":"invalid"}}'],
      ["done-valid-code", "done", '{"ok":false,"error":{"code":"system_denied"}}'],
      ["done-passed", "done", '{"reachable":true,"warnings":["Old prose"]}'],
      ["failed-sql-null", "failed", null],
      ["failed-scalar", "failed", "false"],
      ["failed-null-code", "failed", '{"kind":"retryable","code":null}'],
      ["failed-invalid-code", "failed", '{"kind":"permanent","code":"invalid"}'],
      ["failed-valid-code", "failed", '{"kind":"permanent","code":"system_denied"}'],
      [
        "manage-membership",
        "done",
        '{"reachable":true,"missingPermissions":["groups:manage-membership"]}',
      ],
      ["queued", "queued", null],
    ];
    await tdb.ownerDb
      .insertInto("outbox_task")
      .values(
        checks.map(([idempotency_key, status, result]) => ({
          operation: "check_connection",
          system_id: system.id,
          idempotency_key,
          status,
          result,
        })),
      )
      .execute();
    await migrateToLatest(tdb.ownerDb);
  }, 120_000);

  afterAll(async () => {
    await tdb?.stop();
  }, 60_000);

  const loadResults = async () => {
    const rows = await tdb.appDb
      .selectFrom("outbox_task")
      .select(["idempotency_key", "result"])
      .execute();
    return Object.fromEntries(rows.map((row) => [row.idempotency_key, row.result]));
  };

  it("backfills valid codes for terminal checks of every stored JSON shape", async () => {
    const results = await loadResults();
    const unavailable = {
      ok: false,
      error: { code: "system_unavailable" },
      missingPermissions: [],
      warnings: [],
    };
    expect(results).toMatchObject({
      "done-sql-null": unavailable,
      "done-object": unavailable,
      "done-no-code": unavailable,
      "done-invalid-code": unavailable,
      "done-valid-code": { ...unavailable, error: { code: "system_denied" } },
      "done-passed": { ok: true, warnings: [] },
      "failed-sql-null": { code: "unknown" },
      "failed-scalar": { code: "unknown" },
      "failed-null-code": { code: "system_unavailable" },
      "failed-invalid-code": { code: "unknown" },
      "failed-valid-code": { code: "system_denied" },
      queued: null,
    });
  });

  it("preserves a denied Keycloak membership permission under its canonical code", async () => {
    const results = await loadResults();
    expect(results["manage-membership"]).toMatchObject({
      ok: false,
      error: { code: "system_denied" },
      missingPermissions: ["groups_manage_memberships"],
    });
  });

  it("migrates completed checks containing non-object JSON", async () => {
    await returnToPreviousMigration();
    const system = await tdb.appDb
      .selectFrom("target_system")
      .select("id")
      .executeTakeFirstOrThrow();
    await tdb.ownerDb
      .insertInto("outbox_task")
      .values(
        ["null", "true", "[]"].map((result, index) => ({
          operation: "check_connection",
          status: "done",
          system_id: system.id,
          idempotency_key: `non-object-${index}`,
          result,
        })),
      )
      .execute();
    await migrateToLatest(tdb.ownerDb);

    const results = await loadResults();
    const unavailable = {
      ok: false,
      error: { code: "system_unavailable" },
      missingPermissions: [],
      warnings: [],
    };
    expect(results).toMatchObject({
      "non-object-0": unavailable,
      "non-object-1": unavailable,
      "non-object-2": unavailable,
    });
  });
});

describe("retired check warning migration", () => {
  const MIGRATION = "014_check_connection_retired_warning";
  let tdb: TestDatabase;

  const returnToPreviousMigration = async () => {
    const migrator = new Migrator({
      db: tdb.ownerDb,
      provider: new TSFileMigrationProvider({
        migrationFolder: fileURLToPath(new URL("../src/migrations", import.meta.url)),
      }),
    });
    const previous = MIGRATION_NAMES[MIGRATION_NAMES.indexOf(MIGRATION) - 1];
    if (!previous) throw new Error(`${MIGRATION} is not a known migration`);
    const { error } = await migrator.migrateTo(previous);
    if (error) throw error;
  };

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await returnToPreviousMigration();

    const system = await tdb.ownerDb
      .insertInto("target_system")
      .values({
        code: "retired",
        name: "Retired Warning System",
        connector_type: "keycloak",
        mark: 0,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const checkedAt = "2026-11-27T12:40:00Z";
    const check = { operation: "check_connection", system_id: system.id, status: "done" } as const;
    await tdb.ownerDb
      .insertInto("outbox_task")
      .values([
        {
          ...check,
          idempotency_key: "retired-only",
          result: { ok: true, checkedAt, warnings: ["version_unknown"] },
        },
        {
          ...check,
          idempotency_key: "retired-first",
          result: {
            ok: true,
            checkedAt,
            warnings: ["version_unknown", "version_unsupported", "admin_permissions_disabled"],
          },
        },
        {
          ...check,
          idempotency_key: "retired-on-denial",
          result: {
            ok: false,
            checkedAt,
            error: { code: "system_denied" },
            missingPermissions: ["groups_view"],
            warnings: ["version_unknown"],
          },
        },
        {
          operation: "refresh_snapshot",
          system_id: system.id,
          idempotency_key: "other-operation",
          status: "done",
          result: { warnings: ["version_unknown"] },
        },
      ])
      .execute();
    await migrateToLatest(tdb.ownerDb);
  }, 120_000);

  afterAll(async () => {
    await tdb?.stop();
  }, 60_000);

  it("drops the retired code from stored checks and keeps the other warnings in order", async () => {
    const rows = await tdb.appDb
      .selectFrom("outbox_task")
      .select(["idempotency_key", "result"])
      .execute();
    const results = Object.fromEntries(rows.map((row) => [row.idempotency_key, row.result]));
    expect(results).toMatchObject({
      "retired-only": { ok: true, warnings: [] },
      "retired-first": {
        ok: true,
        warnings: ["version_unsupported", "admin_permissions_disabled"],
      },
      "retired-on-denial": { ok: false, missingPermissions: ["groups_view"], warnings: [] },
    });
    expect(results["other-operation"]).toEqual({ warnings: ["version_unknown"] });
  });
});

describe("PostgreSQL schema migrations and constraints", () => {
  let tdb: TestDatabase;
  let person1Id: string;
  let person2Id: string;
  let systemId: string;
  let accountId: string;
  let ent1Id: string;
  let ent2Id: string;
  let grant1Id: string;
  let grant2Id: string;
  let requestId: string;
  let requestItemId: string;
  let runId: string;
  let notificationId: string;
  let authUserId: string;

  beforeAll(async () => {
    tdb = await createTestDatabase();

    const p1 = await tdb.ownerDb
      .insertInto("person")
      .values({ login: "alice", full_name: "Alice Example", email: "Alice@Example.com" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const p2 = await tdb.ownerDb
      .insertInto("person")
      .values({ login: "bob", full_name: "Bob Example", email: "bob@example.com" })
      .returning("id")
      .executeTakeFirstOrThrow();
    person1Id = p1.id;
    person2Id = p2.id;

    const sys = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "keycloak", name: "Keycloak", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    systemId = sys.id;

    const acc = await tdb.ownerDb
      .insertInto("external_account")
      .values({
        system_id: systemId,
        external_id: "ext-alice",
        login: "alice",
        person_id: person1Id,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    accountId = acc.id;

    const e1 = await tdb.ownerDb
      .insertInto("entitlement")
      .values({
        system_id: systemId,
        code: "dev",
        name: "Developers",
        external_ref: JSON.stringify({ object: "/groups/dev" }),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const e2 = await tdb.ownerDb
      .insertInto("entitlement")
      .values({
        system_id: systemId,
        code: "ops",
        name: "Operations",
        external_ref: JSON.stringify({ object: "/groups/ops" }),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    ent1Id = e1.id;
    ent2Id = e2.id;

    const req = await tdb.ownerDb
      .insertInto("request")
      .values({
        author_id: person1Id,
        beneficiary_id: person1Id,
        justification: "Need access for work",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    requestId = req.id;

    const ri = await tdb.ownerDb
      .insertInto("request_item")
      .values({
        request_id: requestId,
        entitlement_id: ent1Id,
        kind: "grant",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    requestItemId = ri.id;

    await tdb.ownerDb
      .insertInto("approval")
      .values({
        request_item_id: requestItemId,
        step: 1,
        approver_id: person2Id,
        decision: "approved",
      })
      .execute();

    // Perpetual grant (expires_at IS NULL) succeeds.
    const g1 = await tdb.ownerDb
      .insertInto("access_grant")
      .values({
        person_id: person1Id,
        entitlement_id: ent1Id,
        origin: "import",
        status: "active",
        expires_at: null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    grant1Id = g1.id;

    const g2 = await tdb.ownerDb
      .insertInto("access_grant")
      .values({
        person_id: person2Id,
        entitlement_id: ent2Id,
        origin: "bootstrap",
        status: "active",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    grant2Id = g2.id;

    const run = await tdb.ownerDb
      .insertInto("reconcile_run")
      .values({ system_id: systemId, ceiling: "observe" })
      .returning("id")
      .executeTakeFirstOrThrow();
    runId = run.id;

    await tdb.ownerDb
      .insertInto("drift_event")
      .values({
        run_id: runId,
        entitlement_id: ent2Id,
        kind: "extra",
        external_account_id: accountId,
      })
      .execute();

    await tdb.ownerDb
      .insertInto("drift_event")
      .values({
        run_id: runId,
        entitlement_id: ent1Id,
        kind: "missing",
        grant_id: grant1Id,
      })
      .execute();

    const notif = await tdb.ownerDb
      .insertInto("notification")
      .values({
        event: "request.created",
        channel: "pachka",
        dedupe_key: "notif-1",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    notificationId = notif.id;

    authUserId = "user-1";
    await tdb.ownerDb
      .insertInto("auth_user")
      .values({
        id: authUserId,
        name: "Alice Example",
        email: "alice@example.com",
        person_id: person1Id,
        locale: "ru",
      })
      .execute();

    await tdb.ownerDb
      .insertInto("outbox_task")
      .values({
        operation: "sync_grant",
        grant_id: grant1Id,
        idempotency_key: "sync-grant-active",
        status: "queued",
      })
      .execute();
  }, 120_000);

  afterAll(async () => {
    await tdb?.stop();
  }, 60_000);

  it("creates all expected tables and is idempotent on re-run", async () => {
    const tables = await sql<{ tablename: string }>`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename NOT LIKE 'kysely_migration%'
      ORDER BY tablename
    `.execute(tdb.ownerDb);

    expect(tables.rows.map((r) => r.tablename)).toEqual(EXPECTED_TABLES);

    const secondRun = await migrateToLatest(tdb.ownerDb);
    expect(secondRun).toEqual([]);
  });

  it("keeps token and password columns exclusively on auth_account and stores no secrets", async () => {
    const secretColumns = await sql<{ table_name: string; column_name: string }>`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (
          column_name LIKE '%token%'
          OR column_name LIKE '%password%'
          OR column_name LIKE '%secret%'
        )
      ORDER BY table_name, column_name
    `.execute(tdb.ownerDb);

    expect(secretColumns.rows).toEqual([
      { table_name: "auth_account", column_name: "access_token" },
      { table_name: "auth_account", column_name: "access_token_expires_at" },
      { table_name: "auth_account", column_name: "id_token" },
      { table_name: "auth_account", column_name: "password" },
      { table_name: "auth_account", column_name: "refresh_token" },
      { table_name: "auth_account", column_name: "refresh_token_expires_at" },
      { table_name: "auth_session", column_name: "token" },
    ]);
  });

  it("allows only SELECT on kysely_migration and denies all privileges on kysely_migration_lock", async () => {
    const privileges = await sql<{
      table_name: string;
      can_select: boolean;
      can_insert: boolean;
      can_update: boolean;
      can_delete: boolean;
      can_truncate: boolean;
    }>`
      SELECT
        t AS table_name,
        has_table_privilege(${DB_APP_ROLE}, format('public.%I', t), 'SELECT') AS can_select,
        has_table_privilege(${DB_APP_ROLE}, format('public.%I', t), 'INSERT') AS can_insert,
        has_table_privilege(${DB_APP_ROLE}, format('public.%I', t), 'UPDATE') AS can_update,
        has_table_privilege(${DB_APP_ROLE}, format('public.%I', t), 'DELETE') AS can_delete,
        has_table_privilege(${DB_APP_ROLE}, format('public.%I', t), 'TRUNCATE') AS can_truncate
      FROM unnest(ARRAY['kysely_migration', 'kysely_migration_lock']) AS t
      ORDER BY t
    `.execute(tdb.ownerDb);

    expect(privileges.rows).toEqual([
      {
        table_name: "kysely_migration",
        can_select: true,
        can_insert: false,
        can_update: false,
        can_delete: false,
        can_truncate: false,
      },
      {
        table_name: "kysely_migration_lock",
        can_select: false,
        can_insert: false,
        can_update: false,
        can_delete: false,
        can_truncate: false,
      },
    ]);

    const journalRows = await sql<{ name: string }>`
      SELECT name FROM kysely_migration ORDER BY name
    `.execute(tdb.appDb);
    expect(journalRows.rows.map((row) => row.name)).toEqual([
      "001_domain_schema",
      "002_auth_schema",
      "003_app_role_grants",
      "004_auth_user_theme",
      "005_entitlement_details",
      "006_check_connection_error_code",
      "014_check_connection_retired_warning",
    ]);

    const expectPermissionDenied = async (run: () => Promise<unknown>): Promise<void> => {
      let code: unknown;
      try {
        await run();
      } catch (error) {
        code =
          typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
      }
      expect(code).toBe("42501");
    };

    await expectPermissionDenied(() =>
      sql`INSERT INTO kysely_migration (name, timestamp) VALUES ('999_tamper', '2026-01-01T00:00:00Z')`.execute(
        tdb.appDb,
      ),
    );
    await expectPermissionDenied(() =>
      sql`UPDATE kysely_migration SET name = '999_tamper' WHERE name = '001_domain_schema'`.execute(
        tdb.appDb,
      ),
    );
    await expectPermissionDenied(() =>
      sql`DELETE FROM kysely_migration WHERE name = '001_domain_schema'`.execute(tdb.appDb),
    );
    await expectPermissionDenied(() =>
      sql`SELECT id FROM kysely_migration_lock`.execute(tdb.appDb),
    );
    await expectPermissionDenied(() =>
      sql`UPDATE kysely_migration_lock SET is_locked = 1`.execute(tdb.appDb),
    );
  });

  it("blocks duplicate queued outbox_task and allows re-queuing after done", async () => {
    const first = await tdb.ownerDb
      .insertInto("outbox_task")
      .values({
        operation: "refresh_snapshot",
        system_id: systemId,
        idempotency_key: "snapshot-requeue",
        status: "queued",
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    let dupCode: unknown;
    try {
      await tdb.ownerDb
        .insertInto("outbox_task")
        .values({
          operation: "refresh_snapshot",
          system_id: systemId,
          idempotency_key: "snapshot-requeue",
          status: "queued",
        })
        .execute();
    } catch (error) {
      dupCode =
        typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    }
    expect(dupCode).toBe("23505");

    await tdb.ownerDb
      .updateTable("outbox_task")
      .set({ status: "done" })
      .where("id", "=", first.id)
      .execute();

    const requeued = await tdb.ownerDb
      .insertInto("outbox_task")
      .values({
        operation: "refresh_snapshot",
        system_id: systemId,
        idempotency_key: "snapshot-requeue",
        status: "queued",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    expect(Number(requeued.id)).toBeGreaterThan(Number(first.id));
  });

  it("enforces all schema constraints in a tabular rejection suite", async () => {
    const cases: Array<{ name: string; run: () => Promise<unknown> }> = [
      {
        name: "second open grant for same person and entitlement",
        run: () =>
          tdb.ownerDb
            .insertInto("access_grant")
            .values({
              person_id: person1Id,
              entitlement_id: ent1Id,
              origin: "import",
              status: "pending",
            })
            .execute(),
      },
      {
        name: "second external_account for same person in same system",
        run: () =>
          tdb.ownerDb
            .insertInto("external_account")
            .values({
              system_id: systemId,
              external_id: "ext-alice-2",
              person_id: person1Id,
            })
            .execute(),
      },
      {
        name: "duplicate (system_id, external_id) in external_account",
        run: () =>
          tdb.ownerDb
            .insertInto("external_account")
            .values({
              system_id: systemId,
              external_id: "ext-alice",
              person_id: person2Id,
            })
            .execute(),
      },
      {
        name: "second entitlement for same external object in system",
        run: () =>
          tdb.ownerDb
            .insertInto("entitlement")
            .values({
              system_id: systemId,
              code: "dev-dup",
              name: "Duplicate Developers",
              external_ref: JSON.stringify({ object: "/groups/dev" }),
            })
            .execute(),
      },
      {
        name: "second employee with same email case-insensitively",
        run: () =>
          tdb.ownerDb
            .insertInto("person")
            .values({
              login: "alice-2",
              full_name: "Alice Two",
              email: "ALICE@example.com",
              kind: "employee",
            })
            .execute(),
      },
      {
        name: "two decisions for same request_item step",
        run: () =>
          tdb.ownerDb
            .insertInto("approval")
            .values({
              request_item_id: requestItemId,
              step: 1,
              approver_id: person1Id,
              decision: "approved",
            })
            .execute(),
      },
      {
        name: "two decisions by same approver on same request_item",
        run: () =>
          tdb.ownerDb
            .insertInto("approval")
            .values({
              request_item_id: requestItemId,
              step: 2,
              approver_id: person2Id,
              decision: "approved",
            })
            .execute(),
      },
      {
        name: "extension request_item without grant_id",
        run: () =>
          tdb.ownerDb
            .insertInto("request_item")
            .values({
              request_id: requestId,
              entitlement_id: ent2Id,
              kind: "extension",
              grant_id: null,
            })
            .execute(),
      },
      {
        name: "grant request_item with grant_id",
        run: () =>
          tdb.ownerDb
            .insertInto("request_item")
            .values({
              request_id: requestId,
              entitlement_id: ent2Id,
              kind: "grant",
              grant_id: grant2Id,
            })
            .execute(),
      },
      {
        name: "extension request_item referencing grant of different entitlement",
        run: () =>
          tdb.ownerDb
            .insertInto("request_item")
            .values({
              request_id: requestId,
              entitlement_id: ent2Id,
              kind: "extension",
              grant_id: grant1Id,
            })
            .execute(),
      },
      {
        name: "outbox_task with mismatched subject for operation",
        run: () =>
          tdb.ownerDb
            .insertInto("outbox_task")
            .values({
              operation: "sync_grant",
              system_id: systemId,
              idempotency_key: "bad-subject-1",
            })
            .execute(),
      },
      {
        name: "second queued outbox_task with same idempotency_key",
        run: () =>
          tdb.ownerDb
            .insertInto("outbox_task")
            .values({
              operation: "sync_grant",
              grant_id: grant1Id,
              idempotency_key: "sync-grant-active",
              status: "queued",
            })
            .execute(),
      },
      {
        name: "extra drift_event without external_account_id",
        run: () =>
          tdb.ownerDb
            .insertInto("drift_event")
            .values({
              run_id: runId,
              entitlement_id: ent1Id,
              kind: "extra",
              external_account_id: null,
            })
            .execute(),
      },
      {
        name: "missing drift_event without grant_id",
        run: () =>
          tdb.ownerDb
            .insertInto("drift_event")
            .values({
              run_id: runId,
              entitlement_id: ent1Id,
              kind: "missing",
              grant_id: null,
            })
            .execute(),
      },
      {
        name: "second open extra drift_event for same entitlement and account",
        run: () =>
          tdb.ownerDb
            .insertInto("drift_event")
            .values({
              run_id: runId,
              entitlement_id: ent2Id,
              kind: "extra",
              external_account_id: accountId,
            })
            .execute(),
      },
      {
        name: "second open missing drift_event for same grant",
        run: () =>
          tdb.ownerDb
            .insertInto("drift_event")
            .values({
              run_id: runId,
              entitlement_id: ent1Id,
              kind: "missing",
              grant_id: grant1Id,
            })
            .execute(),
      },
      {
        name: "accepted resolution on missing drift_event",
        run: () =>
          tdb.ownerDb
            .insertInto("drift_event")
            .values({
              run_id: runId,
              entitlement_id: ent2Id,
              kind: "missing",
              grant_id: grant2Id,
              resolved_at: new Date(),
              resolution: "accepted",
            })
            .execute(),
      },
      {
        name: "auth_user.locale outside ru and en",
        run: () =>
          tdb.ownerDb
            .insertInto("auth_user")
            .values({
              id: "user-bad-locale",
              name: "Bad Locale",
              email: "locale@example.com",
              locale: "de",
            })
            .execute(),
      },
      {
        name: "duplicate notification.dedupe_key",
        run: () =>
          tdb.ownerDb
            .insertInto("notification")
            .values({
              id: undefined,
              event: "request.created",
              channel: "pachka",
              dedupe_key: "notif-1",
            })
            .execute(),
      },
      {
        name: "non-null access_token in auth_account",
        run: () =>
          tdb.ownerDb
            .insertInto("auth_account")
            .values({
              id: "acc-1",
              user_id: authUserId,
              provider_id: "keycloak",
              account_id: "sub-1",
              access_token: "forbidden-token-value",
            })
            .execute(),
      },
      {
        name: "non-null refresh_token in auth_account",
        run: () =>
          tdb.ownerDb
            .insertInto("auth_account")
            .values({
              id: "acc-2",
              user_id: authUserId,
              provider_id: "keycloak",
              account_id: "sub-2",
              refresh_token: "forbidden-refresh-value",
            })
            .execute(),
      },
      {
        name: "non-null id_token in auth_account",
        run: () =>
          tdb.ownerDb
            .insertInto("auth_account")
            .values({
              id: "acc-3",
              user_id: authUserId,
              provider_id: "keycloak",
              account_id: "sub-3",
              id_token: "forbidden-id-value",
            })
            .execute(),
      },
      {
        name: "non-null password in auth_account",
        run: () =>
          tdb.ownerDb
            .insertInto("auth_account")
            .values({
              id: "acc-4",
              user_id: authUserId,
              provider_id: "keycloak",
              account_id: "sub-4",
              password: "forbidden-password-value",
            })
            .execute(),
      },
      {
        name: "cancelled request_item without cancel_reason",
        run: () =>
          tdb.ownerDb
            .insertInto("request_item")
            .values({
              request_id: requestId,
              entitlement_id: ent2Id,
              status: "cancelled",
              cancel_reason: null,
            })
            .execute(),
      },
      {
        name: "pending request_item with cancel_reason",
        run: () =>
          tdb.ownerDb
            .insertInto("request_item")
            .values({
              request_id: requestId,
              entitlement_id: ent2Id,
              status: "pending",
              cancel_reason: "author_cancelled",
            })
            .execute(),
      },
      {
        name: "request_item with out-of-list cancel_reason",
        run: () =>
          tdb.ownerDb
            .insertInto("request_item")
            .values({
              request_id: requestId,
              entitlement_id: ent2Id,
              status: "cancelled",
              cancel_reason: "not_in_list",
            })
            .execute(),
      },
      {
        name: "access_grant with out-of-list revoke_reason",
        run: () =>
          tdb.ownerDb
            .insertInto("access_grant")
            .values({
              person_id: person2Id,
              entitlement_id: ent1Id,
              origin: "import",
              status: "revoked",
              revoked_at: new Date(),
              revoke_reason: "unknown_reason",
            })
            .execute(),
      },
      {
        name: "target_system with mark below 0",
        run: () =>
          tdb.ownerDb
            .insertInto("target_system")
            .values({
              code: "sys-mark-neg",
              name: "Bad Mark",
              connector_type: "gitlab",
              mark: -1,
            })
            .execute(),
      },
      {
        name: "target_system with mark above 11",
        run: () =>
          tdb.ownerDb
            .insertInto("target_system")
            .values({
              code: "sys-mark-high",
              name: "Bad Mark",
              connector_type: "gitlab",
              mark: 12,
            })
            .execute(),
      },
      {
        name: "target_system with favicon exceeding 64 KB",
        run: () =>
          tdb.ownerDb
            .insertInto("target_system")
            .values({
              code: "sys-icon-big",
              name: "Big Icon",
              connector_type: "gitlab",
              mark: 1,
              icon: Buffer.alloc(65537, 1),
              icon_type: "image/png",
              icon_at: new Date(),
            })
            .execute(),
      },
      {
        name: "target_system with unsupported favicon content type",
        run: () =>
          tdb.ownerDb
            .insertInto("target_system")
            .values({
              code: "sys-icon-svg",
              name: "SVG Icon",
              connector_type: "gitlab",
              mark: 1,
              icon: Buffer.from("svg"),
              icon_type: "image/svg+xml",
              icon_at: new Date(),
            })
            .execute(),
      },
      {
        name: "target_system with favicon missing icon_type and icon_at",
        run: () =>
          tdb.ownerDb
            .insertInto("target_system")
            .values({
              code: "sys-icon-partial",
              name: "Partial Icon",
              connector_type: "gitlab",
              mark: 1,
              icon: Buffer.from([1, 2, 3]),
              icon_type: null,
              icon_at: null,
            })
            .execute(),
      },
    ];

    // Reference notificationId so it is verified as used in setup.
    expect(Number(notificationId)).toBeGreaterThan(0);

    for (const tc of cases) {
      let failed = false;
      try {
        await tc.run();
      } catch {
        failed = true;
      }
      if (!failed) {
        throw new Error(`Expected constraint rejection for case: ${tc.name}`);
      }
    }
  });
});
