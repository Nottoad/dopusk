import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { loadConfig } from "@dopusk/config";
import {
  createKeycloakConnectorSchema,
  KEYCLOAK_CONNECTOR_SCHEMA,
  type KeycloakClientRoleRef,
  type KeycloakExternalRef,
} from "@dopusk/connector-keycloak";
import {
  type Connector,
  ConnectorError,
  type ConnectorSchema,
  type ConnectorSchemaMap,
  type MutationResult,
} from "@dopusk/connector-kit";
import {
  AUDIT_ACTION,
  AUDIT_OBJECT_TYPE,
  type CatalogOptions,
  createEntitlement,
  createOutbox,
  enqueueOutboxTask,
  getCatalogItem,
  getEntitlementDetail,
  listAdminCatalog,
  retryEntitlementApply,
  type UserActor,
  updateEntitlement,
} from "@dopusk/core";
import { createApiBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createNotifier } from "@dopusk/notify";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import {
  collectConfigSecretValues,
  createDefaultConnectorRegistry,
  createSystemConnectorResolver,
  createWorker,
} from "../src/index";

interface GroupState {
  realmRoles: Set<string>;
  clientRoles: Set<string>;
}

function clientRoleKey(entry: KeycloakClientRoleRef): string {
  return `${entry.client}:${entry.role}`;
}

function parseClientRoleKey(key: string): KeycloakClientRoleRef {
  const idx = key.indexOf(":");
  return { client: key.slice(0, idx), role: key.slice(idx + 1) };
}

class StubApplyConnector implements Connector<KeycloakExternalRef> {
  private readonly schema: ConnectorSchema<KeycloakExternalRef>;
  readonly groups = new Map<string, GroupState>();
  readonly knownRealmRoles = new Set<string>(["app-viewer", "app-editor"]);
  readonly knownClientRoles = new Set<string>([
    "sample-app:sample-reader",
    "sample-app:sample-writer",
  ]);
  readonly ensureCalls: KeycloakExternalRef[] = [];
  nextError: ConnectorError | null = null;

  constructor(schema: ConnectorSchema<KeycloakExternalRef>) {
    this.schema = schema;
  }

  describe(): ConnectorSchema<KeycloakExternalRef> {
    return this.schema;
  }

  async check() {
    return { reachable: true as const, missingPermissions: [], warnings: [] };
  }

  async listObjects() {
    return [];
  }

  async listMembers() {
    return [];
  }

  async grant() {
    return { result: "already" as const };
  }

  async revoke() {
    return { result: "already" as const };
  }

  async ensureEntitlement(ref: KeycloakExternalRef): Promise<MutationResult> {
    this.ensureCalls.push(ref);
    if (this.nextError) {
      const err = this.nextError;
      this.nextError = null;
      throw err;
    }

    const desiredRealm = new Set(ref.realmRoles ?? []);
    const desiredClient = new Set((ref.clientRoles ?? []).map(clientRoleKey));

    for (const role of desiredRealm) {
      if (!this.knownRealmRoles.has(role)) {
        throw new ConnectorError(
          "permanent",
          "role_missing",
          `Keycloak realm role "${role}" not found (internal debug text)`,
        );
      }
    }
    for (const key of desiredClient) {
      if (!this.knownClientRoles.has(key)) {
        throw new ConnectorError(
          "permanent",
          "role_missing",
          `Keycloak client role "${key}" not found (internal debug text)`,
        );
      }
    }

    let state = this.groups.get(ref.object);
    let groupCreated = false;
    if (!state) {
      state = { realmRoles: new Set(), clientRoles: new Set() };
      this.groups.set(ref.object, state);
      groupCreated = true;
    }

    const addedRealm = [...desiredRealm].filter((r) => !state.realmRoles.has(r)).sort();
    const removedRealm = [...state.realmRoles].filter((r) => !desiredRealm.has(r)).sort();
    const addedClient = [...desiredClient]
      .filter((k) => !state.clientRoles.has(k))
      .sort()
      .map(parseClientRoleKey);
    const removedClient = [...state.clientRoles]
      .filter((k) => !desiredClient.has(k))
      .sort()
      .map(parseClientRoleKey);

    state.realmRoles = desiredRealm;
    state.clientRoles = desiredClient;

    if (
      !groupCreated &&
      addedRealm.length === 0 &&
      removedRealm.length === 0 &&
      addedClient.length === 0 &&
      removedClient.length === 0
    ) {
      return { result: "already" };
    }

    return {
      result: "changed",
      details: {
        object: ref.object,
        groupCreated,
        added: { realmRoles: addedRealm, clientRoles: addedClient },
        removed: { realmRoles: removedRealm, clientRoles: removedClient },
      },
    };
  }
}

async function waitForTaskDoneOrFailed(tdb: TestDatabase, taskId: string, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const row = await tdb.appDb
      .selectFrom("outbox_task")
      .select(["id", "status", "attempts", "last_error", "result"])
      .where("id", "=", taskId)
      .executeTakeFirstOrThrow();
    if (
      (row.status === "done" || row.status === "failed") &&
      !row.last_error?.startsWith("[outbox failure handler pending]")
    ) {
      return row;
    }
    await Bun.sleep(50);
  }
  throw new Error(`Timed out waiting for outbox_task ${taskId}`);
}

async function waitUntil(
  predicate: () => Promise<boolean> | boolean,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) {
      return;
    }
    await Bun.sleep(50);
  }
  throw new Error("Timed out waiting for condition");
}

describe("worker apply_entitlement handler", () => {
  let tdb: TestDatabase;
  let kcSystemId: string;
  let gitlabSystemId: string;
  let adminActor: UserActor;
  let apiBoss: ReturnType<typeof createApiBoss>;
  let worker: ReturnType<typeof createWorker>;
  let clock: ManualClock;
  let kcConnector: StubApplyConnector;
  let catalogOptions: CatalogOptions;
  let webhookStub: ReturnType<typeof Bun.serve>;
  const receivedNotifications: Array<{ message: string }> = [];

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
    await tdb.ownerDb
      .insertInto("setting")
      .values({ key: "defaultLanguage", value: JSON.stringify("en"), revision: 1 })
      .execute();

    webhookStub = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: async (req) => {
        const body = (await req.json()) as { message?: string };
        receivedNotifications.push({ message: body.message ?? "" });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    const kcSys = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "keycloak-main", name: "Keycloak Main", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    kcSystemId = kcSys.id;

    const glSys = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "gitlab-main", name: "GitLab Main", connector_type: "gitlab", mark: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();
    gitlabSystemId = glSys.id;

    const adminPerson = await tdb.appDb
      .insertInto("person")
      .values({
        login: "kuznetsov",
        full_name: "Oleg Kuznetsov",
        email: "oleg.kuznetsov@example.com",
        status: "active",
      })
      .returning("id")
      .executeTakeFirstOrThrow();

    adminActor = {
      kind: "user",
      userId: "auth-admin-1",
      personId: Number(adminPerson.id),
      login: "kuznetsov",
      role: "admin",
      locale: "en",
    };

    const config = loadConfig(
      {
        DOPUSK_ENV: "test",
        DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
        DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
        DOPUSK_AUTH_CLIENT_ID: "dopusk-web",
        DOPUSK_AUTH_IDENTITY_SYSTEM: "keycloak-main",
        DOPUSK_DATABASE_URL: tdb.appUrl,
        KC_SECRET: "kc-apply-test-secret",
        GL_TOKEN: "glpat-apply-test-token",
        OPS_WEBHOOK_URL: `http://127.0.0.1:${webhookStub.port}/hook`,
      },
      {
        profile: "worker",
        yaml: [
          "app:",
          "  baseUrl: https://dopusk.example.com",
          "auth:",
          "  issuer: https://idp.example.com/realms/main",
          "  clientId: dopusk-web",
          "  identitySystem: keycloak-main",
          "outbox:",
          "  retryLimit: 1",
          "  retryDelay: 1s",
          "  retryDelayMax: 1s",
          "notify:",
          "  channels:",
          "    - name: ops-alerts",
          "      adapter: pachka",
          "      webhookUrlEnv: OPS_WEBHOOK_URL",
          "  routes:",
          '    "*": ops-alerts',
          "systems:",
          "  - code: keycloak-main",
          "    name: Keycloak Main",
          "    type: keycloak",
          "    connection:",
          "      baseUrl: https://idp.example.com",
          "      realm: main",
          "      clientId: dopusk-connector",
          "      forbiddenRoles:",
          "        realm:",
          "          - realm-admin-custom",
          "    secrets:",
          "      clientSecretEnv: KC_SECRET",
          "  - code: gitlab-main",
          "    name: GitLab Main",
          "    type: gitlab",
          "    connection:",
          "      baseUrl: https://gitlab.example.com",
          "    secrets:",
          "      tokenEnv: GL_TOKEN",
          "",
        ].join("\n"),
      },
    );

    const kcSchema = createKeycloakConnectorSchema({
      forbiddenRoles: { realm: ["realm-admin-custom"] },
    });
    kcConnector = new StubApplyConnector(kcSchema);

    clock = new ManualClock("2026-07-10T12:00:00.000Z");
    const secretValues = collectConfigSecretValues(config);
    const defaultResolver = createSystemConnectorResolver(
      config,
      createDefaultConnectorRegistry(clock),
      secretValues,
    );

    worker = createWorker({
      config,
      db: tdb.appDb,
      clock,
      resolveConnector: (code) => (code === "keycloak-main" ? kcConnector : defaultResolver(code)),
      port: 0,
      hostname: "127.0.0.1",
      pollingIntervalSeconds: 0.5,
    });

    apiBoss = createApiBoss(tdb.appUrl);
    apiBoss.on("error", () => {});
    await apiBoss.start();
    await worker.start();

    const schemas: ConnectorSchemaMap = {
      "keycloak-main": kcSchema,
      "gitlab-main": KEYCLOAK_CONNECTOR_SCHEMA,
    };
    const notifier = createNotifier({ boss: apiBoss, config, outboxConfig: config.outbox });
    catalogOptions = {
      clock,
      config,
      schemas,
      outbox: createOutbox({ boss: apiBoss, outboxConfig: config.outbox }),
      notify: (trx, event) => notifier.notify(trx, event),
    };
  }, 120_000);

  afterAll(async () => {
    await worker?.stop();
    await apiBoss?.stop();
    webhookStub?.stop(true);
    await tdb?.stop();
  }, 60_000);

  it("reports a real apply retry reason and clears it after success", async () => {
    const inserted = await tdb.appDb
      .insertInto("entitlement")
      .values({
        system_id: kcSystemId,
        code: "retry-status",
        name: "Retry Status",
        external_ref: { object: "/eng/retry-status", realmRoles: ["app-viewer"] },
        approval_class: "standard",
        term_policy: "perpetual",
        is_requestable: true,
        reconcile_mode: "observe",
      })
      .returning(["id", "revision"])
      .executeTakeFirstOrThrow();
    kcConnector.groups.set("/eng/retry-status", {
      realmRoles: new Set(["app-viewer"]),
      clientRoles: new Set(),
    });
    kcConnector.nextError = new ConnectorError("retryable", "system_unavailable", "503 temporary");
    const task = await tdb.appDb.transaction().execute((trx) =>
      enqueueOutboxTask(trx, apiBoss, {
        operation: "apply_entitlement",
        entitlementId: inserted.id,
        revision: inserted.revision,
        retryLimit: 2,
        retryDelaySeconds: 5,
      }),
    );
    await waitUntil(async () => {
      const row = await tdb.appDb
        .selectFrom("outbox_task")
        .select(["status", "last_error"])
        .where("id", "=", task.id)
        .executeTakeFirstOrThrow();
      return row.status === "queued" && row.last_error !== null;
    });
    const check = async (state: "retrying" | "applied", error?: "system_unavailable") => {
      const id = Number(inserted.id);
      const [card, detail, list] = await Promise.all([
        getCatalogItem(tdb.appDb, adminActor, id, catalogOptions),
        getEntitlementDetail(tdb.appDb, adminActor, id, catalogOptions),
        listAdminCatalog(tdb.appDb, adminActor, { q: "retry-status" }, catalogOptions),
      ]);
      expect(list.items).toHaveLength(1);
      for (const item of [card, detail, list.items[0]]) {
        expect(item?.applyState).toBe(state);
        expect(item?.lastApplyError).toBe(error);
      }
    };
    await check("retrying", "system_unavailable");
    expect((await waitForTaskDoneOrFailed(tdb, task.id)).status).toBe("done");
    await check("applied");
  }, 30_000);

  it("applies new entitlement, updates roles, audits changes, notifies admins, and handles already on repeat", async () => {
    const webhookCountBefore = receivedNotifications.length;
    const created = await createEntitlement(
      tdb.appDb,
      adminActor,
      {
        system: "keycloak-main",
        code: "eng-backend",
        name: "Engineering Backend",
        externalRef: {
          object: "/eng/backend",
          realmRoles: ["app-viewer"],
          clientRoles: { "sample-app": ["sample-reader"] },
        },
        approvalClass: "standard",
        termPolicy: "perpetual",
        isRequestable: true,
        reconcileMode: "observe",
      },
      catalogOptions,
    );

    const tasksAfterCreate = await tdb.appDb
      .selectFrom("outbox_task")
      .select("id")
      .where("entitlement_id", "=", String(created.id))
      .where("operation", "=", "apply_entitlement")
      .orderBy("id", "asc")
      .execute();
    expect(tasksAfterCreate).toHaveLength(1);
    const createTaskId = tasksAfterCreate[0]?.id ?? "";

    const createTask = await waitForTaskDoneOrFailed(tdb, createTaskId);
    expect(createTask.status).toBe("done");
    expect(createTask.result).toMatchObject({
      result: "changed",
      object: "/eng/backend",
      groupCreated: true,
      added: {
        realmRoles: ["app-viewer"],
        clientRoles: [{ client: "sample-app", role: "sample-reader" }],
      },
      removed: { realmRoles: [], clientRoles: [] },
    });

    const detailAfterCreate = await getEntitlementDetail(
      tdb.appDb,
      adminActor,
      created.id,
      catalogOptions,
    );
    expect(detailAfterCreate.applyState).toBe("applied");

    const groupCreatedAudit = await tdb.appDb
      .selectFrom("audit_event")
      .selectAll()
      .where("object_type", "=", AUDIT_OBJECT_TYPE.ENTITLEMENT)
      .where("object_id", "=", String(created.id))
      .where("action", "=", AUDIT_ACTION.GROUP_CREATED)
      .executeTakeFirst();
    expect(groupCreatedAudit).toBeDefined();
    expect(groupCreatedAudit?.details).toMatchObject({
      systemCode: "keycloak-main",
      object: "/eng/backend",
      groupCreated: true,
      added: {
        realmRoles: ["app-viewer"],
        clientRoles: [{ client: "sample-app", role: "sample-reader" }],
      },
    });

    await waitUntil(() => receivedNotifications.length >= webhookCountBefore + 1);
    expect(receivedNotifications[webhookCountBefore]?.message).toContain(
      "Group roles changed: Engineering Backend",
    );
    expect(receivedNotifications[webhookCountBefore]?.message).toContain("Oleg Kuznetsov");

    // Edit roles: add app-editor & sample-writer, remove app-viewer & sample-reader
    clock.advanceBy(60_000);
    await updateEntitlement(
      tdb.appDb,
      adminActor,
      created.id,
      {
        revision: detailAfterCreate.revision,
        externalRef: {
          object: "/eng/backend",
          realmRoles: ["app-editor"],
          clientRoles: { "sample-app": ["sample-writer"] },
        },
        confirm: true,
      },
      catalogOptions,
    );

    const tasksAfterUpdate = await tdb.appDb
      .selectFrom("outbox_task")
      .select("id")
      .where("entitlement_id", "=", String(created.id))
      .where("operation", "=", "apply_entitlement")
      .orderBy("id", "asc")
      .execute();
    expect(tasksAfterUpdate).toHaveLength(2);
    const updateTaskId = tasksAfterUpdate[1]?.id ?? "";

    const updateTask = await waitForTaskDoneOrFailed(tdb, updateTaskId);
    expect(updateTask.status).toBe("done");
    expect(updateTask.result).toMatchObject({
      result: "changed",
      groupCreated: false,
      added: {
        realmRoles: ["app-editor"],
        clientRoles: [{ client: "sample-app", role: "sample-writer" }],
      },
      removed: {
        realmRoles: ["app-viewer"],
        clientRoles: [{ client: "sample-app", role: "sample-reader" }],
      },
    });

    const rolesChangedAudit = await tdb.appDb
      .selectFrom("audit_event")
      .selectAll()
      .where("object_type", "=", AUDIT_OBJECT_TYPE.ENTITLEMENT)
      .where("object_id", "=", String(created.id))
      .where("action", "=", AUDIT_ACTION.GROUP_ROLES_CHANGED)
      .executeTakeFirst();
    expect(rolesChangedAudit).toBeDefined();
    expect(rolesChangedAudit?.details).toMatchObject({
      groupCreated: false,
      added: {
        realmRoles: ["app-editor"],
        clientRoles: [{ client: "sample-app", role: "sample-writer" }],
      },
      removed: {
        realmRoles: ["app-viewer"],
        clientRoles: [{ client: "sample-app", role: "sample-reader" }],
      },
    });

    await waitUntil(() => receivedNotifications.length >= webhookCountBefore + 2);
    expect(receivedNotifications[webhookCountBefore + 1]?.message).toContain(
      "Group roles changed: Engineering Backend",
    );

    // Repeat apply (Retry) when Keycloak state already matches -> already, no new audit/notification
    const repeatTaskId = await retryEntitlementApply(
      tdb.appDb,
      adminActor,
      created.id,
      catalogOptions,
    );
    const repeatTask = await waitForTaskDoneOrFailed(tdb, String(repeatTaskId));
    expect(repeatTask.status).toBe("done");
    expect(repeatTask.result).toMatchObject({ result: "already", object: "/eng/backend" });

    await Bun.sleep(200);
    expect(receivedNotifications).toHaveLength(webhookCountBefore + 2);
    const groupAudits = await tdb.appDb
      .selectFrom("audit_event")
      .select("action")
      .where("object_type", "=", AUDIT_OBJECT_TYPE.ENTITLEMENT)
      .where("object_id", "=", String(created.id))
      .where("action", "in", [AUDIT_ACTION.GROUP_CREATED, AUDIT_ACTION.GROUP_ROLES_CHANGED])
      .execute();
    expect(groupAudits).toHaveLength(2);
  }, 20_000);

  it("marks missing role permanent failure, notifies admins without raw text, and succeeds after retry/fix", async () => {
    const webhookCountBefore = receivedNotifications.length;
    const created = await createEntitlement(
      tdb.appDb,
      adminActor,
      {
        system: "keycloak-main",
        code: "missing-role-res",
        name: "Missing Role Resource",
        externalRef: {
          object: "/eng/missing-role",
          realmRoles: ["does-not-exist"],
        },
        approvalClass: "standard",
        termPolicy: "perpetual",
        isRequestable: true,
        reconcileMode: "observe",
      },
      catalogOptions,
    );

    const [firstTask] = await tdb.appDb
      .selectFrom("outbox_task")
      .select("id")
      .where("entitlement_id", "=", String(created.id))
      .where("operation", "=", "apply_entitlement")
      .execute();

    const failedTask = await waitForTaskDoneOrFailed(tdb, firstTask?.id ?? "");
    expect(failedTask.status).toBe("failed");
    expect(failedTask.attempts).toBe(1);
    expect(failedTask.result).toEqual({ kind: "permanent", code: "role_missing" });

    const detailFailed = await getEntitlementDetail(
      tdb.appDb,
      adminActor,
      created.id,
      catalogOptions,
    );
    expect(detailFailed.applyState).toBe("failed");

    await waitUntil(() => receivedNotifications.length >= webhookCountBefore + 1);
    const failureMsg = receivedNotifications[webhookCountBefore]?.message ?? "";
    expect(failureMsg).toContain("Resource not applied: Missing Role Resource");
    expect(failureMsg).toContain("role or client not found in the system");
    expect(failureMsg).not.toContain("internal debug text");

    // Suppose the missing role is created externally in Keycloak, then admin clicks Retry
    kcConnector.knownRealmRoles.add("does-not-exist");
    const retryTaskId = await retryEntitlementApply(
      tdb.appDb,
      adminActor,
      created.id,
      catalogOptions,
    );
    const retryTask = await waitForTaskDoneOrFailed(tdb, String(retryTaskId));
    expect(retryTask.status).toBe("done");
    expect(retryTask.result).toMatchObject({ result: "changed", groupCreated: true });

    const detailApplied = await getEntitlementDetail(
      tdb.appDb,
      adminActor,
      created.id,
      catalogOptions,
    );
    expect(detailApplied.applyState).toBe("applied");

    await waitUntil(() => receivedNotifications.length >= webhookCountBefore + 2);
  }, 20_000);

  it("blocks forbidden role in job before calling connector and notifies on exhausted retryable failures", async () => {
    const webhookCountBefore = receivedNotifications.length;
    const insertedForbidden = await tdb.appDb
      .insertInto("entitlement")
      .values({
        system_id: kcSystemId,
        code: "bypassed-forbidden",
        name: "Bypassed Forbidden",
        external_ref: {
          object: "/eng/forbidden",
          realmRoles: ["realm-admin-custom"],
        },
        approval_class: "privileged",
        term_policy: "perpetual",
        is_requestable: true,
        reconcile_mode: "observe",
      })
      .returning(["id", "revision"])
      .executeTakeFirstOrThrow();

    const callsBeforeForbidden = kcConnector.ensureCalls.length;
    const forbiddenTask = await tdb.appDb.transaction().execute((trx) =>
      enqueueOutboxTask(trx, apiBoss, {
        operation: "apply_entitlement",
        entitlementId: insertedForbidden.id,
        revision: insertedForbidden.revision,
        retryLimit: 3,
        retryDelaySeconds: 1,
      }),
    );

    const forbiddenResult = await waitForTaskDoneOrFailed(tdb, forbiddenTask.id);
    expect(forbiddenResult.status).toBe("failed");
    expect(forbiddenResult.attempts).toBe(1);
    expect(forbiddenResult.result).toEqual({ kind: "permanent", code: "system_denied" });
    expect(kcConnector.ensureCalls).toHaveLength(callsBeforeForbidden);

    await waitUntil(() => receivedNotifications.length >= webhookCountBefore + 1);
    expect(receivedNotifications[webhookCountBefore]?.message).toContain(
      "Resource not applied: Bypassed Forbidden",
    );

    // Retryable error retries then marks failed with system_unavailable and notifies admins
    const insertedRetryable = await tdb.appDb
      .insertInto("entitlement")
      .values({
        system_id: kcSystemId,
        code: "retryable-fail",
        name: "Retryable Fail",
        external_ref: { object: "/eng/retryable-fail", realmRoles: ["app-viewer"] },
        approval_class: "standard",
        term_policy: "perpetual",
        is_requestable: true,
        reconcile_mode: "observe",
      })
      .returning(["id", "revision"])
      .executeTakeFirstOrThrow();

    kcConnector.nextError = new ConnectorError("retryable", "system_unavailable", "503 temporary");
    // Fail on the retry attempt too
    const origEnsure = kcConnector.ensureEntitlement.bind(kcConnector);
    kcConnector.ensureEntitlement = async () => {
      throw new ConnectorError("retryable", "system_unavailable", "503 temporary");
    };
    try {
      const retryableTask = await tdb.appDb.transaction().execute((trx) =>
        enqueueOutboxTask(trx, apiBoss, {
          operation: "apply_entitlement",
          entitlementId: insertedRetryable.id,
          revision: insertedRetryable.revision,
          retryLimit: 1,
          retryDelaySeconds: 1,
        }),
      );
      const retryableResult = await waitForTaskDoneOrFailed(tdb, retryableTask.id);
      expect(retryableResult.status).toBe("failed");
      expect(retryableResult.attempts).toBe(2);
      expect(retryableResult.result).toEqual({ kind: "retryable", code: "system_unavailable" });

      await waitUntil(() => receivedNotifications.length >= webhookCountBefore + 2);
      expect(receivedNotifications[webhookCountBefore + 1]?.message).toContain(
        "Resource not applied: Retryable Fail",
      );
      expect(receivedNotifications[webhookCountBefore + 1]?.message).toContain(
        "the system is unavailable",
      );
    } finally {
      kcConnector.ensureEntitlement = origEnsure;
      kcConnector.nextError = null;
    }

    // System without ensureEntitlement (GitLab) skips cleanly
    const insertedGl = await tdb.appDb
      .insertInto("entitlement")
      .values({
        system_id: gitlabSystemId,
        code: "gl-core",
        name: "GitLab Core",
        external_ref: { object: "group:platform/core", accessLevel: "developer" },
        approval_class: "standard",
        term_policy: "perpetual",
        is_requestable: true,
        reconcile_mode: "observe",
      })
      .returning(["id", "revision"])
      .executeTakeFirstOrThrow();

    const glTask = await tdb.appDb.transaction().execute((trx) =>
      enqueueOutboxTask(trx, apiBoss, {
        operation: "apply_entitlement",
        entitlementId: insertedGl.id,
        revision: insertedGl.revision,
      }),
    );
    const glResult = await waitForTaskDoneOrFailed(tdb, glTask.id);
    expect(glResult.status).toBe("done");
    expect(glResult.result).toEqual({ result: "skipped" });
  }, 20_000);
});
