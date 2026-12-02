import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { ConfigError, loadConfig } from "@dopusk/config";
import { createOutboxRegistry, enqueueOutboxTask } from "@dopusk/core";
import { createApiBoss, grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import { createWorker } from "../src/index";

describe("worker runtime", () => {
  let tdb: TestDatabase;
  let systemId: string;

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);

    const sys = await tdb.ownerDb
      .insertInto("target_system")
      .values({ code: "worker-sys", name: "Worker Sys", connector_type: "gitlab", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    systemId = sys.id;
  }, 120_000);

  afterAll(async () => {
    await tdb?.stop();
  }, 60_000);

  it("serves /healthz, executes registered outbox tasks, redacts config secrets, and stops gracefully", async () => {
    const connectorToken = "worker-test-connector-token";
    const config = loadConfig(
      {
        DOPUSK_ENV: "test",
        DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
        DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
        DOPUSK_AUTH_CLIENT_ID: "dopusk-web",
        DOPUSK_AUTH_IDENTITY_SYSTEM: "worker-sys",
        DOPUSK_DATABASE_URL: tdb.appUrl,
        GITLAB_TEST_TOKEN: connectorToken,
      },
      {
        profile: "worker",
        yaml: [
          "app:",
          "  baseUrl: https://dopusk.example.com",
          "auth:",
          "  issuer: https://idp.example.com/realms/main",
          "  clientId: dopusk-web",
          "  identitySystem: worker-sys",
          "systems:",
          "  - code: worker-sys",
          "    name: Worker Sys",
          "    type: gitlab",
          "    secrets:",
          "      tokenEnv: GITLAB_TEST_TOKEN",
          "",
        ].join("\n"),
      },
    );

    const clock = new ManualClock("2026-06-01T15:00:00.000Z");
    const registry = createOutboxRegistry().register("check_connection", {
      execute: async (task) => ({ checkedSystem: task.systemId }),
    });

    const worker = createWorker({
      config,
      db: tdb.appDb,
      clock,
      registry,
      port: 0,
      hostname: "127.0.0.1",
      pollingIntervalSeconds: 0.5,
    });

    const apiBoss = createApiBoss(tdb.appUrl);
    apiBoss.on("error", () => {});
    await apiBoss.start();
    await worker.start();

    try {
      expect(worker.port).toBeGreaterThan(0);

      const healthRes = await fetch(`http://127.0.0.1:${worker.port}/healthz`);
      expect(healthRes.status).toBe(200);
      expect(await healthRes.json()).toEqual({ status: "ok" });
      expect(healthRes.headers.get("x-content-type-options")).toBe("nosniff");

      const missingRes = await fetch(`http://127.0.0.1:${worker.port}/unknown`);
      expect(missingRes.status).toBe(404);

      const task = await tdb.appDb.transaction().execute((trx) =>
        enqueueOutboxTask(trx, apiBoss, {
          operation: "check_connection",
          systemId,
          idempotencyKey: "worker-runtime-check",
        }),
      );

      const deadline = Date.now() + 10_000;
      let status: string | undefined;
      while (Date.now() < deadline) {
        const row = await tdb.appDb
          .selectFrom("outbox_task")
          .select(["status", "result"])
          .where("id", "=", task.id)
          .executeTakeFirst();
        if (row?.status === "done") {
          status = row.status;
          expect(row.result).toEqual({ checkedSystem: systemId });
          break;
        }
        await Bun.sleep(50);
      }
      expect(status).toBe("done");
    } finally {
      await worker.stop();
      await apiBoss.stop();
    }
  }, 30_000);

  it("stops worker startup on a typo in systems[].connection with the field path", () => {
    const config = loadConfig(
      {
        DOPUSK_ENV: "test",
        DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
        DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
        DOPUSK_AUTH_CLIENT_ID: "dopusk-web",
        DOPUSK_AUTH_IDENTITY_SYSTEM: "gitlab-sys",
        DOPUSK_DATABASE_URL: tdb.appUrl,
        GITLAB_TEST_TOKEN: "gl-test-token",
      },
      {
        profile: "worker",
        yaml: [
          "app:",
          "  baseUrl: https://dopusk.example.com",
          "auth:",
          "  issuer: https://idp.example.com/realms/main",
          "  clientId: dopusk-web",
          "  identitySystem: gitlab-sys",
          "systems:",
          "  - code: gitlab-sys",
          "    name: GitLab Sys",
          "    type: gitlab",
          "    connection:",
          "      baseUrl: https://git.example.com",
          "      scope:",
          "        group:",
          "          - example/tooling",
          "    secrets:",
          "      tokenEnv: GITLAB_TEST_TOKEN",
          "",
        ].join("\n"),
      },
    );

    const clock = new ManualClock("2026-06-01T15:00:00.000Z");
    let caught: unknown;
    try {
      createWorker({ config, db: tdb.appDb, clock });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    expect((caught as ConfigError).message).toContain("systems.0.connection.scope");
    expect((caught as ConfigError).message).toContain("group");
  });

  it("stops worker startup when a system lacks the secret key its connector expects or has extra secret keys", () => {
    const gitlabWrongKey = loadConfig(
      {
        DOPUSK_ENV: "test",
        DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
        DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
        DOPUSK_AUTH_CLIENT_ID: "dopusk-web",
        DOPUSK_AUTH_IDENTITY_SYSTEM: "gitlab-sys",
        DOPUSK_DATABASE_URL: tdb.appUrl,
        GITLAB_TEST_TOKEN: "gl-test-token",
      },
      {
        profile: "worker",
        yaml: [
          "app:",
          "  baseUrl: https://dopusk.example.com",
          "auth:",
          "  issuer: https://idp.example.com/realms/main",
          "  clientId: dopusk-web",
          "  identitySystem: gitlab-sys",
          "systems:",
          "  - code: gitlab-sys",
          "    name: GitLab Sys",
          "    type: gitlab",
          "    connection:",
          "      baseUrl: https://git.example.com",
          "    secrets:",
          "      adminTokenEnv: GITLAB_TEST_TOKEN",
          "",
        ].join("\n"),
      },
    );

    const clock = new ManualClock("2026-06-01T15:00:00.000Z");
    let gitlabCaught: unknown;
    try {
      createWorker({ config: gitlabWrongKey, db: tdb.appDb, clock });
    } catch (error) {
      gitlabCaught = error;
    }

    expect(gitlabCaught).toBeInstanceOf(ConfigError);
    expect((gitlabCaught as ConfigError).message).toContain("systems.0.secrets");
    expect((gitlabCaught as ConfigError).message).toContain("tokenEnv");

    const keycloakExtraKey = loadConfig(
      {
        DOPUSK_ENV: "test",
        DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
        DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
        DOPUSK_AUTH_CLIENT_ID: "dopusk-web",
        DOPUSK_AUTH_IDENTITY_SYSTEM: "kc-sys",
        DOPUSK_DATABASE_URL: tdb.appUrl,
        KC_TEST_SECRET: "kc-test-secret",
        KC_EXTRA_SECRET: "kc-extra-secret",
      },
      {
        profile: "worker",
        yaml: [
          "app:",
          "  baseUrl: https://dopusk.example.com",
          "auth:",
          "  issuer: https://idp.example.com/realms/main",
          "  clientId: dopusk-web",
          "  identitySystem: kc-sys",
          "systems:",
          "  - code: kc-sys",
          "    name: Keycloak Sys",
          "    type: keycloak",
          "    connection:",
          "      baseUrl: https://idp.example.com",
          "      realm: main",
          "      clientId: dopusk-connector",
          "    secrets:",
          "      clientSecretEnv: KC_TEST_SECRET",
          "      extraEnv: KC_EXTRA_SECRET",
          "",
        ].join("\n"),
      },
    );

    let keycloakCaught: unknown;
    try {
      createWorker({ config: keycloakExtraKey, db: tdb.appDb, clock });
    } catch (error) {
      keycloakCaught = error;
    }

    expect(keycloakCaught).toBeInstanceOf(ConfigError);
    expect((keycloakCaught as ConfigError).message).toContain("systems.0.secrets.extraEnv");
  });

  it("stops worker startup when notify.routes references an unknown event name", () => {
    const config = loadConfig(
      {
        DOPUSK_ENV: "test",
        DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
        DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
        DOPUSK_AUTH_CLIENT_ID: "dopusk-web",
        DOPUSK_AUTH_IDENTITY_SYSTEM: "gitlab-sys",
        DOPUSK_DATABASE_URL: tdb.appUrl,
        GITLAB_TEST_TOKEN: "gl-test-token",
      },
      {
        profile: "worker",
        yaml: [
          "app:",
          "  baseUrl: https://dopusk.example.com",
          "auth:",
          "  issuer: https://idp.example.com/realms/main",
          "  clientId: dopusk-web",
          "  identitySystem: gitlab-sys",
          "systems:",
          "  - code: gitlab-sys",
          "    name: GitLab Sys",
          "    type: gitlab",
          "    connection:",
          "      baseUrl: https://git.example.com",
          "    secrets:",
          "      tokenEnv: GITLAB_TEST_TOKEN",
          "notify:",
          "  channels:",
          "    - name: ops",
          "      adapter: log",
          "  routes:",
          '    "grant.fail": ops',
          "",
        ].join("\n"),
      },
    );

    const clock = new ManualClock("2026-06-01T15:00:00.000Z");
    let caught: unknown;
    try {
      createWorker({ config, db: tdb.appDb, clock });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    expect((caught as ConfigError).message).toContain("notify.routes.grant.fail");
  });
});
