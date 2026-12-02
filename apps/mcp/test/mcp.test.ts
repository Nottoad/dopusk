import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Readable } from "node:stream";
import { loadConfig } from "@dopusk/config";
import {
  driftAcceptResponseSchema,
  grantsMineResponseSchema,
  itemDecisionResponseSchema,
  personCardSchema,
  requestDetailSchema,
  taskAcceptedSchema,
} from "@dopusk/contract";
import {
  type Actor,
  type AgentScope,
  type AgentTokenRecord,
  AUDIT_ACTION,
  createAgentAuthenticator,
  createRequest,
  digestAgentToken,
} from "@dopusk/core";
import { createApiBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { configureLogging } from "@dopusk/observability";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import type { PgBoss } from "pg-boss";
import { z } from "zod";
import { createMcpHttpHandler, runMcpStdio } from "../src/index";

const replySchema = z.object({
  result: z
    .object({
      structuredContent: z.unknown().optional(),
      isError: z.boolean().optional(),
      tools: z.array(z.object({ name: z.string() })).optional(),
      protocolVersion: z.string().optional(),
    })
    .optional(),
  error: z.object({ code: z.number(), message: z.string() }).optional(),
});

describe("MCP Streamable HTTP", () => {
  const clock = new ManualClock("2026-07-01T10:00:00.000Z");
  const tokens = new Map<string, AgentTokenRecord>();
  const authenticate = createAgentAuthenticator(
    async (digest) => tokens.get(digest) ?? null,
    clock,
  );
  const config = loadConfig({
    DOPUSK_ENV: "test",
    DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
    DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
    DOPUSK_AUTH_CLIENT_ID: "dopusk",
    DOPUSK_AUTH_IDENTITY_SYSTEM: "keycloak",
  });
  let testDb: TestDatabase;
  let boss: PgBoss;
  let server: Bun.Server<undefined>;
  let requester: Actor & { kind: "user" };
  let owner: Actor & { kind: "user" };
  let admin: Actor & { kind: "user" };
  let systemId: string;
  let ownGrantId: number;
  let otherGrantId: number;
  let requestToken: string;
  let readToken: string;
  let ownerToken: string;
  let adminToken: string;
  let nextId = 0;

  async function seedPerson(login: string, role: "admin" | "user" = "user") {
    const identity = await testDb.appDb
      .insertInto("person")
      .values({ login, full_name: login, kind: "employee", status: "active" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const { id: userId } = await testDb.appDb
      .insertInto("auth_user")
      .values({
        id: crypto.randomUUID(),
        person_id: identity.id,
        name: login,
        email: `${login}@example.com`,
        locale: "en",
        role,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { kind: "user" as const, personId: Number(identity.id), userId, role, login };
  }

  async function issueToken(
    person: typeof requester,
    scopes: readonly AgentScope[],
    overrides: Partial<AgentTokenRecord> = {},
  ): Promise<string> {
    const token = `dpsk_ag_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url")}`;
    const digest = await digestAgentToken(token);
    if (!digest) {
      throw new Error("Missing token digest");
    }
    tokens.set(digest, {
      id: crypto.randomUUID(),
      personId: person.personId,
      role: person.role,
      login: person.login,
      personStatus: "active",
      banned: false,
      banExpires: null,
      expiresAt: new Date(clock.now().getTime() + 60_000),
      revokedAt: null,
      scopes,
      ...overrides,
    });
    return token;
  }

  async function seedEntitlement(
    code: string,
    approvalClass: "standard" | "privileged" = "standard",
  ) {
    const { id } = await testDb.appDb
      .insertInto("entitlement")
      .values({
        system_id: systemId,
        code,
        name: code,
        approval_class: approvalClass,
        external_ref: JSON.stringify({ object: `/${code}` }),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await testDb.appDb
      .insertInto("entitlement_owner")
      .values({ entitlement_id: id, person_id: String(owner.personId) })
      .execute();
    return id;
  }

  async function seedGrant(personId: number, entitlement: string) {
    const { id } = await testDb.appDb
      .insertInto("access_grant")
      .values({
        person_id: String(personId),
        entitlement_id: entitlement,
        status: "active",
        origin: "import",
        valid_from: clock.now(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return Number(id);
  }

  async function seedRequest(code: string, approvalClass?: "privileged") {
    const entitlementId = Number(await seedEntitlement(code, approvalClass));
    const request = await createRequest(
      testDb.appDb,
      requester,
      { items: [{ entitlementId }], justification: "Required for the support rotation" },
      { clock, notify: async () => {} },
    );
    const [item] = request.items;
    if (!item) {
      throw new Error("Missing request item");
    }
    return item.id;
  }

  async function seedDrift(code: string, person: typeof requester) {
    const { id: accountId } = await testDb.appDb
      .insertInto("external_account")
      .values({
        system_id: systemId,
        external_id: person.login,
        login: person.login,
        person_id: String(person.personId),
      })
      .onConflict((conflict) =>
        conflict.columns(["system_id", "external_id"]).doUpdateSet({ login: person.login }),
      )
      .returning("id")
      .executeTakeFirstOrThrow();
    const { id: runId } = await testDb.appDb
      .insertInto("reconcile_run")
      .values({ system_id: systemId, ceiling: "observe" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const { id } = await testDb.appDb
      .insertInto("drift_event")
      .values({
        run_id: runId,
        kind: "extra",
        external_account_id: accountId,
        entitlement_id: await seedEntitlement(code),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return Number(id);
  }

  function makeRequest(
    token: string | undefined,
    body: unknown,
    headers: Record<string, string> = {},
  ): Request {
    return new Request(new URL("/mcp", server.url), {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    });
  }

  function post(token: string | undefined, body: unknown, headers?: Record<string, string>) {
    return fetch(makeRequest(token, body, headers));
  }

  async function rpc(token: string, method: string, params = {}) {
    const id = ++nextId;
    const response = await post(token, { jsonrpc: "2.0", id, method, params });
    expect(response.status).toBe(200);
    const data: unknown = await response.json();
    expect(data).toMatchObject({ jsonrpc: "2.0", id });
    return replySchema.parse(data);
  }

  function call(token: string, name: string, args = {}) {
    return rpc(token, "tools/call", { name, arguments: args });
  }

  async function stdio(
    token: string,
    messages: readonly object[],
    resolveAgent = authenticate,
  ): Promise<unknown[]> {
    const output: unknown[] = [];
    await runMcpStdio({
      db: testDb.appDb,
      config,
      clock,
      boss,
      authenticate: resolveAgent,
      token,
      input: Readable.from(messages.map((message) => `${JSON.stringify(message)}\n`)),
      writeLine: async (line) => {
        output.push(JSON.parse(line));
      },
    });
    return output;
  }

  async function expectAudit(action: string, objectId: number, personId: number) {
    const event = await testDb.appDb
      .selectFrom("audit_event")
      .select(["actor_kind", "actor_id"])
      .where("action", "=", action)
      .where("object_id", "=", String(objectId))
      .executeTakeFirstOrThrow();
    expect(event).toEqual({ actor_kind: "agent", actor_id: String(personId) });
  }

  beforeAll(async () => {
    testDb = await createTestDatabase();
    await migratePgBoss(testDb.url);
    await grantAppRolePrivileges(testDb.ownerDb);
    boss = createApiBoss(testDb.appUrl);
    await boss.start();
    systemId = (
      await testDb.appDb
        .insertInto("target_system")
        .values({ code: "gitlab", name: "GitLab", connector_type: "gitlab", mark: 1 })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
    requester = await seedPerson("requester");
    owner = await seedPerson("owner");
    admin = await seedPerson("admin", "admin");
    requestToken = await issueToken(requester, [
      "mcp:read",
      "mcp:request",
      "mcp:approve",
      "mcp:drift",
    ]);
    readToken = await issueToken(requester, ["mcp:read"]);
    ownerToken = await issueToken(owner, ["mcp:approve", "mcp:request"]);
    adminToken = await issueToken(admin, ["mcp:read", "mcp:drift", "mcp:request", "mcp:approve"]);
    ownGrantId = await seedGrant(requester.personId, await seedEntitlement("own-resource"));
    otherGrantId = await seedGrant(owner.personId, await seedEntitlement("other-resource"));
    server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: createMcpHttpHandler({
        db: testDb.appDb,
        config,
        clock,
        boss,
        authenticate,
      }),
    });
  });

  afterAll(async () => {
    await server?.stop(true);
    await boss?.stop();
    await testDb?.stop();
  });

  it("initializes and accepts notifications through the authenticated endpoint", async () => {
    expect(
      (
        await rpc(readToken, "initialize", {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "integration test", version: "1" },
        })
      ).result?.protocolVersion,
    ).toBe("2025-11-25");
    expect(
      (await post(readToken, { jsonrpc: "2.0", method: "notifications/initialized" })).status,
    ).toBe(202);
    expect((await post(undefined, {})).status).toBe(401);
    expect((await post(readToken, {}, { origin: "https://other.example.com" })).status).toBe(403);
    expect((await post(readToken, {}, { accept: "application/json" })).status).toBe(406);
    expect((await fetch(new URL("/mcp", server.url))).status).toBe(405);
  });

  it("advertises only tools allowed by both the token and the current role", async () => {
    expect((await rpc(readToken, "tools/list")).result?.tools?.map((tool) => tool.name)).toEqual([
      "list_my_grants",
      "get_person_grants",
    ]);
    expect((await call(readToken, "create_request")).error?.code).toBe(-32001);
    expect((await call(requestToken, "accept_drift", { id: 1 })).error?.code).toBe(-32001);
  });

  it("uses the same tools with one JSON-RPC response per line on stdio", async () => {
    const messages = [
      {
        jsonrpc: "2.0",
        id: "init",
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "integration test", version: "1" },
        },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      {
        jsonrpc: "2.0",
        id: "grants",
        method: "tools/call",
        params: { name: "list_my_grants" },
      },
    ];
    const output = await stdio(readToken, messages);
    expect(output).toHaveLength(2);
    const [init, grants] = output;
    expect(init).toMatchObject({ id: "init", result: { protocolVersion: "2025-11-25" } });
    expect(grants).toMatchObject({
      id: "grants",
      result: { structuredContent: { items: [{ id: ownGrantId }] } },
    });
  });

  it.each([
    ["revoked", (): Partial<AgentTokenRecord> => ({ revokedAt: clock.now() })],
    ["expired", (): Partial<AgentTokenRecord> => ({ expiresAt: clock.now() })],
    ["invalid expiration", (): Partial<AgentTokenRecord> => ({ expiresAt: new Date(Number.NaN) })],
    [
      "infinite expiration",
      (): Partial<AgentTokenRecord> => ({ expiresAt: Number.POSITIVE_INFINITY }),
    ],
    ["disabled person", (): Partial<AgentTokenRecord> => ({ personStatus: "disabled" })],
    ["blocked sign-in", (): Partial<AgentTokenRecord> => ({ banned: true })],
    ["unknown role", (): Partial<AgentTokenRecord> => ({ role: "unknown" })],
  ] as const)("rejects an otherwise valid credential with %s", async (_label, overrides) => {
    const token = await issueToken(requester, ["mcp:read"], overrides());
    const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
    expect((await post(token, ping)).status).toBe(401);
    expect(await stdio(token, [ping])).toMatchObject([{ id: 1, error: { code: -32001 } }]);
  });

  it("uses the current role on every call", async () => {
    const token = await issueToken(admin, ["mcp:drift"]);
    expect((await rpc(token, "tools/list")).result?.tools?.map(({ name }) => name)).toContain(
      "enforce_drift",
    );
    const digest = await digestAgentToken(token);
    const record = tokens.get(digest ?? "");
    if (!record) {
      throw new Error("Missing token record");
    }
    record.role = "user";
    expect((await call(token, "enforce_drift", { id: 1 })).error?.code).toBe(-32001);
  });

  it("logs an authentication failure without credentials and continues stdio", async () => {
    const logs: string[] = [];
    const dispose = await configureLogging({
      component: "mcp-test",
      writeLine: (line) => logs.push(line),
    });
    let failed = false;
    try {
      const output = await stdio(
        readToken,
        [1, 2].map((id) => ({ jsonrpc: "2.0", id, method: "ping" })),
        async (value) => {
          if (!failed) {
            failed = true;
            throw new Error(value);
          }
          return authenticate(value);
        },
      ).catch(() => []);
      expect(output).toMatchObject([
        { id: 1, error: { code: -32603 } },
        { id: 2, result: {} },
      ]);
      expect(logs.some((log) => log.includes("authentication"))).toBe(true);
      expect(logs.some((log) => log.includes(readToken))).toBe(false);
    } finally {
      await dispose();
    }
  });

  it("reports HTTP and tool failures with safe diagnostics", async () => {
    const logs: string[] = [];
    const dispose = await configureLogging({
      component: "mcp-test",
      writeLine: (line) => logs.push(line),
    });
    const failure = Object.assign(new Error(readToken), { code: "08006" });
    const options = { db: testDb.appDb, config, clock, boss, authenticate };
    try {
      const handleAuthFailure = createMcpHttpHandler({
        ...options,
        authenticate: async () => {
          throw failure;
        },
      });
      const ping = makeRequest(readToken, { jsonrpc: "2.0", id: 1, method: "ping" });
      const unavailable = await handleAuthFailure(ping).catch(() => undefined);
      expect(unavailable?.status).toBe(500);
      expect((await unavailable?.text())?.includes(readToken)).toBe(false);

      const db = testDb.appDb.withPlugin({
        transformQuery: () => {
          throw failure;
        },
        transformResult: async ({ result }) => result,
      });
      const handleToolFailure = createMcpHttpHandler({ ...options, db });
      const invocation = makeRequest(readToken, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "list_my_grants" },
      });
      const reply = await handleToolFailure(invocation).catch(() => undefined);
      expect(reply?.status).toBe(200);
      const body = await reply?.text();
      expect(body?.includes(readToken)).toBe(false);
      expect(replySchema.parse(JSON.parse(body ?? "")).error?.code).toBe(-32603);
      expect(logs.some((log) => log.includes("HTTP request") && log.includes("08006"))).toBe(true);
      expect(logs.some((log) => log.includes("tool execution") && log.includes("08006"))).toBe(
        true,
      );
      expect(logs.some((log) => log.includes(readToken))).toBe(false);
    } finally {
      await dispose();
    }
  });

  it("creates a request under the delegated person's identity and records the agent", async () => {
    const entitlementId = Number(await seedEntitlement("requested-resource"));
    const reply = await call(requestToken, "create_request", {
      items: [{ entitlementId }],
      justification: "Required for the support rotation",
    });
    expect(reply.result?.isError).toBe(false);
    const request = requestDetailSchema.parse(reply.result?.structuredContent);
    expect(request.author.id).toBe(requester.personId);
    expect(request.beneficiary.id).toBe(requester.personId);
    await expectAudit(AUDIT_ACTION.REQUEST_SENT, request.id, requester.personId);
  });

  it("rejects a credential accidentally pasted into a tool argument", async () => {
    const entitlementId = Number(await seedEntitlement("credential-argument"));
    const reply = await call(requestToken, "create_request", {
      items: [{ entitlementId }],
      justification: `Required for the support rotation ${readToken}`,
    });
    expect(reply.result?.isError).toBe(true);
    expect(reply.result?.structuredContent).toEqual({ code: "validation" });
    expect(
      await testDb.appDb
        .selectFrom("request_item")
        .select("id")
        .where("entitlement_id", "=", String(entitlementId))
        .executeTakeFirst(),
    ).toBeUndefined();
  });

  it("uses the current request-for-others policy for delegated owners and admins", async () => {
    const entitlementId = Number(await seedEntitlement("requested-for-others"));
    const input = {
      beneficiaryId: admin.personId,
      items: [{ entitlementId }],
      justification: "Required for the support rotation",
    };
    await testDb.appDb
      .insertInto("setting")
      .values({ key: "requestForOthers", value: JSON.stringify("owners_admins") })
      .onConflict((conflict) =>
        conflict.column("key").doUpdateSet({ value: JSON.stringify("owners_admins") }),
      )
      .execute();
    try {
      expect((await call(requestToken, "create_request", input)).result?.structuredContent).toEqual(
        {
          code: "forbidden",
          reason: "request_for_others_off",
        },
      );
      const byOwner = await call(ownerToken, "create_request", input);
      expect(byOwner.result?.isError).toBe(false);
      expect(requestDetailSchema.parse(byOwner.result?.structuredContent).author.id).toBe(
        owner.personId,
      );
      await testDb.appDb
        .updateTable("setting")
        .set({ value: JSON.stringify("admins") })
        .where("key", "=", "requestForOthers")
        .execute();
      const forRequester = { ...input, beneficiaryId: requester.personId };
      expect(
        (await call(ownerToken, "create_request", forRequester)).result?.structuredContent,
      ).toEqual({ code: "forbidden", reason: "request_for_others_off" });
      const byAdmin = await call(adminToken, "create_request", forRequester);
      expect(byAdmin.result?.isError).toBe(false);
      expect(requestDetailSchema.parse(byAdmin.result?.structuredContent).author.id).toBe(
        admin.personId,
      );
    } finally {
      await testDb.appDb.deleteFrom("setting").where("key", "=", "requestForOthers").execute();
    }
  });

  it("lists only the delegated person's own grants", async () => {
    const reply = await call(readToken, "list_my_grants");
    expect(reply.result?.isError).toBe(false);
    expect(
      grantsMineResponseSchema.parse(reply.result?.structuredContent).items.map((g) => g.id),
    ).toEqual([ownGrantId]);
  });

  it("views another person's grants only under the access visibility setting", async () => {
    const input = { id: owner.personId };
    const visible = await call(readToken, "get_person_grants", input);
    const result = personCardSchema.pick({ grants: true }).parse(visible.result?.structuredContent);
    expect(result.grants.map((g) => g.id)).toEqual([otherGrantId]);
    await testDb.appDb
      .insertInto("setting")
      .values({ key: "accessVisibility", value: JSON.stringify("admins") })
      .onConflict((conflict) =>
        conflict.column("key").doUpdateSet({ value: JSON.stringify("admins") }),
      )
      .execute();
    try {
      const hidden = await call(readToken, "get_person_grants", input);
      expect(hidden.result?.structuredContent).toEqual({ code: "forbidden", reason: "visibility" });
      expect((await call(adminToken, "get_person_grants", input)).result?.isError).toBe(false);
      expect(
        (await call(readToken, "get_person_grants", { id: requester.personId })).result?.isError,
      ).toBe(false);
    } finally {
      await testDb.appDb.deleteFrom("setting").where("key", "=", "accessVisibility").execute();
    }
  });

  it("applies approval eligibility to the delegated person and audits the decision", async () => {
    const itemId = await seedRequest("approval-resource");
    const input = { itemId, decision: "approved" };
    const own = await call(requestToken, "decide_request_item", input);
    expect(own.result?.structuredContent).toEqual({ code: "forbidden", reason: "own_request" });
    const reply = await call(ownerToken, "decide_request_item", input);
    expect(reply.result?.isError).toBe(false);
    const { item } = itemDecisionResponseSchema.parse(reply.result?.structuredContent);
    expect(item.id).toBe(itemId);
    await expectAudit(AUDIT_ACTION.DECISION_RECORDED, item.id, owner.personId);
  });

  it.each(["privileged", "onboarding"] as const)(
    "denies an otherwise eligible administrator's agent a decision for %s",
    async (kind) => {
      const itemId = await seedRequest(
        `${kind}-resource`,
        kind === "privileged" ? kind : undefined,
      );
      if (kind === "onboarding") {
        await testDb.appDb
          .updateTable("request")
          .set({ kind })
          .where(
            "id",
            "=",
            testDb.appDb
              .selectFrom("request_item")
              .select("request_id")
              .where("id", "=", String(itemId)),
          )
          .execute();
      }
      const reply = await call(adminToken, "decide_request_item", { itemId, decision: "approved" });
      expect(reply.result?.structuredContent).toEqual({
        code: "forbidden",
        reason: "not_eligible",
      });
      expect(
        await testDb.appDb
          .selectFrom("approval")
          .select("id")
          .where("request_item_id", "=", String(itemId))
          .executeTakeFirst(),
      ).toBeUndefined();
    },
  );

  it("accepts extra drift with an agent audit event", async () => {
    const id = await seedDrift("accepted-drift", requester);
    const reply = await call(adminToken, "accept_drift", { id });
    expect(reply.result?.isError).toBe(false);
    expect(driftAcceptResponseSchema.parse(reply.result?.structuredContent).drift.resolution).toBe(
      "accepted",
    );
    await expectAudit(AUDIT_ACTION.DRIFT_RESOLVED, id, admin.personId);
  });

  it("enforces drift with an agent audit event and rejects the delegated person's own account", async () => {
    const selfDrift = await seedDrift("own-drift", admin);
    const denied = await call(adminToken, "enforce_drift", { id: selfDrift });
    expect(denied.result?.structuredContent).toEqual({ code: "forbidden", reason: "own_account" });
    const id = await seedDrift("enforced-drift", requester);
    const reply = await call(adminToken, "enforce_drift", { id });
    expect(reply.result?.isError).toBe(false);
    const { taskId } = taskAcceptedSchema.parse(reply.result?.structuredContent);
    const task = await testDb.appDb
      .selectFrom("outbox_task")
      .select("requested_by")
      .where("id", "=", String(taskId))
      .executeTakeFirstOrThrow();
    expect(task.requested_by).toBe(String(admin.personId));
    await expectAudit(AUDIT_ACTION.DRIFT_ENFORCE_ENQUEUED, id, admin.personId);
  });
});
