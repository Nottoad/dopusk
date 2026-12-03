import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { loadConfig } from "@dopusk/config";
import {
  type ConnectorAccount,
  ConnectorError,
  ConnectorSecretRejectedError,
  type GrantOptions,
  type MutationResult,
} from "@dopusk/connector-kit";
import { FakeConnector } from "@dopusk/connector-kit/testing";
import { renderProfileQrPng } from "@dopusk/connector-vpn";
import { enqueueOutboxTask, type OutboxTaskInput, TaskError } from "@dopusk/core";
import { createApiBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import type { VpnProfileEmail } from "@dopusk/notify";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { createWorker } from "../src/index";

const clock = new ManualClock("2026-06-01T12:00:00.000Z");
const certificate = "-----BEGIN CERTIFICATE-----\nZml4dHVyZQ==\n-----END CERTIFICATE-----";
const serverPublicKey = Buffer.alloc(32, 3).toString("base64");

function recipient(login: string): string {
  return `${login}@example.test`;
}

function profileKeys(profile: string): [string, string] {
  const privateKey = /^PrivateKey = (\S+)$/m.exec(profile)?.[1];
  const psk = /^PresharedKey = (\S+)$/m.exec(profile)?.[1];
  if (!privateKey || !psk) throw new Error("Profile keys are missing");
  return [privateKey, psk];
}

class Gateway extends FakeConnector {
  readonly applied = new Map<string, (readonly string[])[]>();
  readonly active = new Map<string, Map<string, string>>();
  readonly rejected = new Set<string>();
  readonly loseConfirmation = new Set<string>();
  readonly offline = new Set<string>();

  override async grant(
    account: ConnectorAccount,
    _ref: Parameters<FakeConnector["grant"]>[1],
    options?: GrantOptions,
  ): Promise<MutationResult> {
    if (this.rejected.has(account.externalId)) {
      throw new ConnectorSecretRejectedError("VPN client certificate rejected");
    }
    if (this.offline.has(account.externalId)) {
      throw new ConnectorError("retryable", "system_unavailable", "VPN gateway is offline");
    }
    const current = this.active.get(account.externalId) ?? new Map<string, string>();
    const next = new Map<string, string>();
    for (const device of options?.devices ?? []) {
      if (device.protocol !== "wireguard") throw new Error("Unexpected VPN protocol");
      const psk = device.presharedKey ?? current.get(device.publicKey);
      if (!psk) throw new Error("A new peer needs a PSK");
      next.set(device.publicKey, psk);
    }
    this.active.set(account.externalId, next);
    const history = this.applied.get(account.externalId) ?? [];
    history.push([...next.keys()]);
    this.applied.set(account.externalId, history);
    if (this.loseConfirmation.delete(account.externalId)) {
      this.offline.add(account.externalId);
      throw new ConnectorError("retryable", "system_unavailable", "VPN gateway did not confirm");
    }
    return { result: "changed" };
  }
}

class Identity extends FakeConnector {
  readonly invitations: string[] = [];

  async resendUpdatePasswordEmail(account: ConnectorAccount): Promise<void> {
    this.invitations.push(account.externalId);
  }
}

interface Delivery {
  readonly keys: [string, string];
  readonly activePskMatches: boolean;
  readonly qrMatches: boolean;
}

describe("VPN profile worker", () => {
  let tdb: TestDatabase;
  let apiBoss: ReturnType<typeof createApiBoss>;
  let worker: ReturnType<typeof createWorker>;
  let entitlementId: string;
  let systemId: string;
  let identityId: string;
  const gateway = new Gateway({ capabilities: ["devices"] });
  const identity = new Identity();
  const accountNames = new Map<string, string>();
  const deliveries = new Map<string, Delivery[]>();
  const failures = new Map<string, TaskError["kind"]>();
  const logs: [string, unknown][] = [];

  async function sendProfile(message: VpnProfileEmail) {
    const keys = profileKeys(message.profile);
    const login = message.to.slice(0, message.to.indexOf("@"));
    const account = accountNames.get(login) ?? login;
    const history = deliveries.get(message.to) ?? [];
    history.push({
      keys,
      activePskMatches: [...(gateway.active.get(account)?.values() ?? [])].includes(keys[1]),
      qrMatches: message.qrPng?.equals(renderProfileQrPng(message.profile)) === true,
    });
    deliveries.set(message.to, history);

    const fail = failures.get(message.to);
    if (fail) {
      failures.delete(message.to);
      throw new TaskError(fail, message.profile, {
        code: fail === "retryable" ? "smtp_unavailable" : "smtp_rejected",
      });
    }
  }

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
    const { id } = await tdb.appDb
      .insertInto("target_system")
      .values({ code: "gateway", name: "Gateway", connector_type: "vpn", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    systemId = id;
    ({ id: identityId } = await tdb.appDb
      .insertInto("target_system")
      .values({ code: "identity", name: "Identity", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow());
    const entitlement = await tdb.appDb
      .insertInto("entitlement")
      .values({
        system_id: systemId,
        code: "wireguard",
        name: "WireGuard",
        external_ref: { object: "wg" },
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    entitlementId = entitlement.id;
    await tdb.appDb
      .insertInto("external_object")
      .values({
        system_id: systemId,
        kind: "group",
        external_id: "wg",
        attrs: { protocol: "wireguard", server: { publicKey: serverPublicKey, listenPort: 51820 } },
      })
      .execute();

    const config = loadConfig(
      {
        DOPUSK_ENV: "test",
        DOPUSK_DATABASE_URL: tdb.appUrl,
        DOPUSK_APP_BASE_URL: "https://dopusk.example.test",
        DOPUSK_AUTH_ISSUER: "https://idp.example.test/realms/main",
        DOPUSK_AUTH_CLIENT_ID: "dopusk",
        DOPUSK_AUTH_IDENTITY_SYSTEM: "identity",
        VPN_AGENT_KEY: "test fixture",
        IDENTITY_CLIENT_SECRET: "test fixture",
      },
      {
        profile: "worker",
        yaml: JSON.stringify({
          systems: [
            {
              code: "identity",
              name: "Identity",
              type: "keycloak",
              connection: { baseUrl: "https://idp.example.test", realm: "main" },
              secrets: { clientSecret: "IDENTITY_CLIENT_SECRET" },
            },
            {
              code: "gateway",
              name: "Gateway",
              type: "vpn",
              connection: {
                agentUrl: "https://gateway.example.test",
                agentServerCertificates: certificate,
                agentClientCertificate: certificate,
                endpoints: {
                  wg: {
                    protocol: "wireguard",
                    addressPool: "192.0.2.0/24",
                    publicAddress: "vpn.example.test:51820",
                    routes: ["198.51.100.0/24"],
                  },
                },
              },
              secrets: { agentClientKeyEnv: "VPN_AGENT_KEY" },
            },
          ],
          notify: {
            channels: [{ name: "ops", adapter: "none" }],
            routes: { "vpn.profile_failed": "ops", "secret.rejected": "ops" },
          },
        }),
      },
    );
    apiBoss = createApiBoss(tdb.appUrl);
    await apiBoss.start();
    worker = createWorker({
      config,
      db: tdb.appDb,
      clock,
      resolveConnector: (code) => (code === "identity" ? identity : gateway),
      sendVpnProfile: sendProfile,
      schedules: [],
      port: 0,
      hostname: "127.0.0.1",
      pollingIntervalSeconds: 0.5,
      logger: {
        info: (message, details) => logs.push([message, details]),
        error: (message, details) => logs.push([message, details]),
        warn: (message, details) => logs.push([message, details]),
        debug: (message, details) => logs.push([message, details]),
        fatal: (message, details) => logs.push([message, details]),
      },
    });
    await worker.start();
  }, 120_000);

  afterAll(async () => {
    await worker?.stop();
    await apiBoss?.stop();
    await tdb?.stop();
  }, 60_000);

  async function issue(
    login: string,
    status = "pending",
    grantStatus = "active",
    retryLimit = 1,
    identityAccount?: { signedIn: boolean },
    payload?: Extract<OutboxTaskInput, { operation: "issue_vpn_profile" }>["payload"] | null,
  ) {
    const { id: personId } = await tdb.appDb
      .insertInto("person")
      .values({
        login,
        full_name: login,
        email: recipient(login),
        status,
        disabled_at: status === "disabled" ? clock.now() : null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (identityAccount) {
      await tdb.appDb
        .insertInto("external_account")
        .values({
          person_id: personId,
          system_id: identityId,
          external_id: login,
          login,
        })
        .execute();
      if (identityAccount.signedIn) {
        await tdb.appDb
          .insertInto("auth_user")
          .values({
            id: login,
            name: login,
            email: recipient(login),
            email_verified: true,
            person_id: personId,
            locale: "en",
          })
          .execute();
      }
    }
    const account = accountNames.get(login);
    if (account) {
      await tdb.appDb
        .insertInto("external_account")
        .values({
          person_id: personId,
          system_id: systemId,
          external_id: account,
          login: account,
        })
        .execute();
    }
    const { id: grantId } = await tdb.appDb
      .insertInto("access_grant")
      .values({
        person_id: personId,
        entitlement_id: entitlementId,
        origin: "bootstrap",
        status: grantStatus,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const task = await tdb.appDb.transaction().execute(async (trx) => {
      const task = await enqueueOutboxTask(trx, apiBoss, {
        operation: "issue_vpn_profile",
        grantId,
        payload: payload ?? undefined,
        retryLimit,
        retryDelaySeconds: 0,
        retryBackoff: false,
      });
      if (payload === null) {
        await trx
          .updateTable("outbox_task")
          .set({ payload: {} })
          .where("id", "=", task.id)
          .execute();
      }
      return task;
    });
    expect(task.grantId).toBe(grantId);
    return { grantId, taskId: task.id, personId };
  }

  async function awaitTask(taskId: string) {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const row = await tdb.appDb
        .selectFrom("outbox_task")
        .selectAll()
        .where("id", "=", taskId)
        .executeTakeFirstOrThrow();
      if (row.status !== "queued") return row;
      await Bun.sleep(50);
    }
    throw new Error("VPN profile task did not settle");
  }

  function devices(grantId: string) {
    return tdb.appDb
      .selectFrom("vpn_device")
      .select(["id", "public_key", "revoked_at", "delivered_at"])
      .where("grant_id", "=", grantId)
      .orderBy("id")
      .execute();
  }

  async function awaitRevocation(grantId: string) {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const [device] = await devices(grantId);
      if (device?.revoked_at) return device;
      await Bun.sleep(50);
    }
    throw new Error("Undelivered VPN device was not revoked");
  }

  async function awaitFailureNotice(taskId: string, fromLog?: number) {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const cleanupFailed =
        fromLog !== undefined &&
        logs.slice(fromLog).some(([message]) => message === "outbox failure handler failed");
      const notice = await tdb.appDb
        .selectFrom("notification")
        .select(["event", "payload"])
        .where("dedupe_key", "=", `vpn.profile_failed:${taskId}`)
        .executeTakeFirst();
      if (notice || cleanupFailed) return notice;
      await Bun.sleep(50);
    }
    throw new Error("VPN failure notice did not settle");
  }

  it("reports a rejected gateway client certificate", async () => {
    const login = "profile-certificate";
    gateway.rejected.add(login);
    const { taskId } = await issue(login);
    expect(await awaitFailureNotice(taskId)).toMatchObject({
      event: "vpn.profile_failed",
      payload: { reasonCode: "system_denied" },
    });
    const notice = await tdb.appDb
      .selectFrom("notification")
      .select(["event", "payload"])
      .where("dedupe_key", "=", "secret.rejected:gateway:2026-06-01")
      .executeTakeFirst();
    expect(notice).toMatchObject({
      event: "secret.rejected",
      payload: { systemName: "Gateway" },
    });
  });

  it("alerts while the gateway is offline and retries revocation when it recovers", async () => {
    const login = "profile-gateway-offline";
    gateway.loseConfirmation.add(login);
    const fromLog = logs.length;
    const { taskId, grantId } = await issue(login, "pending", "active", 0);
    try {
      expect(await awaitFailureNotice(taskId, fromLog)).toMatchObject({
        event: "vpn.profile_failed",
        payload: { reasonCode: "system_unavailable" },
      });
      expect(gateway.active.get(login)?.size).toBe(1);
      expect(await devices(grantId)).toHaveLength(0);
      expect(deliveries.has(recipient(login))).toBe(false);
    } finally {
      gateway.offline.delete(login);
    }

    const deadline = Date.now() + 10_000;
    while (gateway.active.get(login)?.size && Date.now() < deadline) await Bun.sleep(50);
    expect(gateway.active.get(login)?.size).toBe(0);
  });

  it("applies the device and its PSK before sending the profile and QR", async () => {
    const login = "profile-first";
    const account = "linked-profile-account";
    accountNames.set(login, account);
    const { grantId, taskId } = await issue(login);
    expect(await awaitTask(taskId)).toMatchObject({
      status: "done",
      payload: { delivery: "email" },
    });

    const mail = deliveries.get(recipient(login)) ?? [];
    expect(mail.length).toBe(1);
    expect(mail[0]?.activePskMatches).toBe(true);
    expect(mail[0]?.qrMatches).toBe(true);
    const [device] = await devices(grantId);
    expect(device?.delivered_at).toEqual(clock.now());
    expect(gateway.applied.get(account)).toEqual([[device?.public_key ?? "missing"]]);
  });

  it("uses email for a profile task queued before the delivery field was added", async () => {
    const login = "profile-legacy";
    const { taskId } = await issue(login, "pending", "active", 1, undefined, null);
    expect(await awaitTask(taskId)).toMatchObject({ status: "done", payload: {} });
    expect(deliveries.get(recipient(login))).toHaveLength(1);
  });

  it("permanently declines a download task without applying or emailing a device", async () => {
    const login = "profile-download";
    const payload = {
      delivery: "download",
      deviceName: "Browser device",
      devicePublicKey: Buffer.alloc(32, 1).toString("base64"),
      recipientKey: Buffer.alloc(1216, 2).toString("base64url"),
    } as const;
    const { grantId, taskId } = await issue(login, "pending", "active", 1, undefined, payload);
    expect(await awaitTask(taskId)).toMatchObject({
      status: "failed",
      attempts: 1,
      payload,
      result: { kind: "permanent", code: "vpn_profile_delivery_unsupported" },
    });
    expect(await devices(grantId)).toEqual([]);
    expect(gateway.applied.has(login)).toBe(false);
    expect(deliveries.has(recipient(login))).toBe(false);
  });

  it("repeats the Keycloak invitation after profile delivery only before first sign-in", async () => {
    const newLogin = "profile-onboarding";
    const existingLogin = "profile-already-signed-in";
    const newcomer = await issue(newLogin, "pending", "active", 1, { signedIn: false });
    const existing = await issue(existingLogin, "active", "active", 1, { signedIn: true });
    expect((await awaitTask(newcomer.taskId)).status).toBe("done");
    expect((await awaitTask(existing.taskId)).status).toBe("done");
    const invites = await tdb.appDb
      .selectFrom("outbox_task")
      .select(["id", "person_id"])
      .where("person_id", "in", [newcomer.personId, existing.personId])
      .where("operation", "=", "ensure_account")
      .execute();
    expect(invites.map(({ person_id }) => person_id)).toEqual([newcomer.personId]);
    const invite = invites[0];
    if (!invite) throw new Error("Missing Keycloak invitation task");
    expect((await awaitTask(invite.id)).status).toBe("done");
    expect(identity.invitations).toEqual([newLogin]);

    const lateInvite = await tdb.appDb.transaction().execute((trx) =>
      enqueueOutboxTask(trx, apiBoss, {
        operation: "ensure_account",
        personId: existing.personId,
        systemId: identityId,
        inviteOnly: true,
        payload: { resendEmail: true, onlyBeforeFirstLogin: true },
      }),
    );
    expect((await awaitTask(lateInvite.id)).result).toEqual({ result: "skipped" });
    expect(identity.invitations).toEqual([newLogin]);
  });

  it("keeps the private key and PSK out of database columns, logs, and audit", async () => {
    const delivered = "profile-audit";
    const rejected = "profile-rejected";
    failures.set(recipient(rejected), "permanent");
    for (const login of [delivered, rejected]) {
      const { grantId, taskId } = await issue(login);
      const task = await awaitTask(taskId);
      expect(task.status).toBe(login === delivered ? "done" : "failed");
      if (login === rejected) {
        const device = await awaitRevocation(grantId);
        expect(await awaitFailureNotice(taskId)).toMatchObject({
          event: "vpn.profile_failed",
          payload: { reasonCode: "smtp_rejected" },
        });
        expect(device.revoked_at).toEqual(clock.now());
        expect(device.delivered_at).toBeNull();
        expect(gateway.active.get(login)?.size).toBe(0);
      }
    }
    const audit = await tdb.appDb
      .selectFrom("audit_event")
      .select("details")
      .where("action", "=", "vpn_profile.issued")
      .execute();
    expect(audit.some(({ details }) => JSON.stringify(details).includes("keyFingerprint"))).toBe(
      true,
    );
    const secrets = [delivered, rejected].flatMap(
      (login) => deliveries.get(recipient(login))?.[0]?.keys ?? [],
    );
    expect(secrets.length).toBe(4);

    const { rows } = await tdb.ownerPool.query<{ identifier: string }>(
      `SELECT format('%I.%I', schemaname, tablename) AS identifier
        FROM pg_tables WHERE schemaname IN ('public', 'pgboss')`,
    );
    expect(rows.length).toBeGreaterThan(0);
    const leakedTables: string[] = [];
    for (const { identifier } of rows) {
      const result = await tdb.ownerPool.query<{ found: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM ${identifier} AS record WHERE EXISTS (
          SELECT 1 FROM unnest($1::text[]) AS secret(value)
          WHERE strpos(row_to_json(record)::text, secret.value) > 0
        )) AS found`,
        [secrets],
      );
      if (result.rows[0]?.found) leakedTables.push(identifier);
    }
    expect(leakedTables).toEqual([]);
    const recorded = JSON.stringify(logs);
    expect(secrets.some((secret) => recorded.includes(secret))).toBe(false);
  });

  it("revokes the undelivered peer on an SMTP retry and generates a new pair and PSK", async () => {
    const login = "profile-retry";
    const account = "linked-retry-account";
    accountNames.set(login, account);
    failures.set(recipient(login), "retryable");
    const { grantId, taskId } = await issue(login);
    const task = await awaitTask(taskId);
    expect(task.status).toBe("done");
    expect(task.attempts).toBe(2);

    const [old, replacement] = await devices(grantId);
    expect(old?.revoked_at).toEqual(clock.now());
    expect(old?.delivered_at).toBeNull();
    expect(replacement?.revoked_at).toBeNull();
    expect(replacement?.delivered_at).toEqual(clock.now());
    expect(old?.public_key).not.toBe(replacement?.public_key);
    expect(gateway.applied.get(account)).toEqual([
      [old?.public_key ?? "missing"],
      [],
      [replacement?.public_key ?? "missing"],
    ]);

    const [first, second] = deliveries.get(recipient(login)) ?? [];
    expect(first?.activePskMatches && second?.activePskMatches).toBe(true);
    expect(first?.keys[0] !== second?.keys[0]).toBe(true);
    expect(first?.keys[1] !== second?.keys[1]).toBe(true);
  });

  it.each([
    { login: "profile-disabled", personStatus: "disabled", grantStatus: "active" },
    { login: "profile-inactive", personStatus: "active", grantStatus: "pending" },
  ])(
    "skips $login without creating a device or sending mail",
    async ({ login, personStatus, grantStatus }) => {
      const { grantId, taskId } = await issue(login, personStatus, grantStatus);
      expect((await awaitTask(taskId)).status).toBe("done");
      expect(await devices(grantId)).toHaveLength(0);
      expect(gateway.applied.has(login)).toBe(false);
      expect(deliveries.has(recipient(login))).toBe(false);
    },
  );
});
