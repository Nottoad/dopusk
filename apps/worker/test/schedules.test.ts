import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { type AppConfig, loadConfig } from "@dopusk/config";
import { FakeConnector } from "@dopusk/connector-kit/testing";
import { grantAppRolePrivileges, migratePgBoss } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import {
  createWorker,
  EXPIRY_SCHEDULE,
  REMINDERS_SCHEDULE,
  SECRET_EXPIRY_SCHEDULE,
} from "../src/index";

function makeConfig(dbUrl: string, withSystems: boolean): AppConfig {
  const systemsYaml = withSystems
    ? [
        "systems:",
        "  - code: gitlab-sys",
        "    name: GitLab Sys",
        "    type: gitlab",
        "    connection:",
        "      baseUrl: https://git.example.com",
        "    secrets:",
        "      tokenEnv: GITLAB_TEST_TOKEN",
      ]
    : ["systems: []"];

  return loadConfig(
    {
      DOPUSK_ENV: "test",
      DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
      DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
      DOPUSK_AUTH_CLIENT_ID: "dopusk-web",
      DOPUSK_AUTH_IDENTITY_SYSTEM: "gitlab-sys",
      DOPUSK_DATABASE_URL: dbUrl,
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
        ...systemsYaml,
        "",
      ].join("\n"),
    },
  );
}

describe("worker stale schedule cleanup", () => {
  let tdb: TestDatabase;

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await migratePgBoss(tdb.url);
    await grantAppRolePrivileges(tdb.ownerDb);
  }, 120_000);

  afterAll(async () => {
    await tdb?.stop();
  }, 60_000);

  it("removes refresh_snapshot schedule when systems are removed from config on restart", async () => {
    const clock = new ManualClock("2026-06-01T15:00:00.000Z");
    const connector = new FakeConnector({ groups: {} });
    const silentLogger = {
      info: () => {},
      error: () => {},
      warn: () => {},
      debug: () => {},
      fatal: () => {},
    };

    const workerWithSystems = createWorker({
      config: makeConfig(tdb.appUrl, true),
      db: tdb.appDb,
      clock,
      resolveConnector: () => connector,
      port: 0,
      hostname: "127.0.0.1",
      pollingIntervalSeconds: 0.5,
      logger: silentLogger,
    });

    await workerWithSystems.start();
    try {
      const schedules = await workerWithSystems.boss.getSchedules();
      const names = schedules.map((s) => s.name).sort();
      expect(names).toContain("snapshot.refresh");
      expect(names).toContain(EXPIRY_SCHEDULE);
      expect(names).toContain(REMINDERS_SCHEDULE);
      expect(names).toContain(SECRET_EXPIRY_SCHEDULE);
      expect(names).toContain("requests.auto_cancel");
    } finally {
      await workerWithSystems.stop();
    }

    const workerWithoutSystems = createWorker({
      config: makeConfig(tdb.appUrl, false),
      db: tdb.appDb,
      clock,
      resolveConnector: () => connector,
      port: 0,
      hostname: "127.0.0.1",
      pollingIntervalSeconds: 0.5,
      logger: silentLogger,
    });

    await workerWithoutSystems.start();
    try {
      const schedules = await workerWithoutSystems.boss.getSchedules();
      const names = schedules.map((s) => s.name).sort();
      expect(names).not.toContain("snapshot.refresh");
      expect(names).toEqual(
        [
          "requests.auto_cancel",
          EXPIRY_SCHEDULE,
          REMINDERS_SCHEDULE,
          SECRET_EXPIRY_SCHEDULE,
        ].sort(),
      );
    } finally {
      await workerWithoutSystems.stop();
    }
  }, 30_000);
});
