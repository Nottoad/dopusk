import { afterAll, beforeAll, expect, it } from "bun:test";
import { loadConfig } from "@dopusk/config";
import type { ExternalMember, ExternalObject } from "@dopusk/connector-kit";
import { externalRefSchema } from "@dopusk/contract";
import { syncTargetSystems } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import {
  applyGroupImport,
  applyMemberImport,
  applySystemSnapshot,
  previewGroupImport,
  runSystemReconcile,
} from "../../src/index";

const actor = {
  kind: "user",
  userId: "admin",
  personId: 1,
  login: "admin",
  role: "admin",
  locale: "en",
} as const;
const clock = new ManualClock("2026-10-01T10:00:00.000Z");
let tdb: TestDatabase;

beforeAll(async () => {
  tdb = await createTestDatabase();
}, 120_000);
afterAll(async () => {
  await tdb?.stop();
}, 60_000);

it("imports scoped GitLab objects and matching members only, and is idempotent", async () => {
  const db = tdb.appDb;
  const config = loadConfig(
    {
      DOPUSK_ENV: "test",
      DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
      DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
      DOPUSK_AUTH_CLIENT_ID: "web",
      DOPUSK_AUTH_IDENTITY_SYSTEM: "keycloak",
      DOPUSK_DATABASE_URL: tdb.appUrl,
      DOPUSK_AUTH_SECRET: "test-session-secret-value-32-bytes",
      DOPUSK_OIDC_CLIENT_SECRET: "test-oidc-secret-value",
    },
    {
      profile: "api",
      yaml: `
app:
  baseUrl: https://dopusk.example.com
auth:
  issuer: https://idp.example.com/realms/main
  clientId: web
  identitySystem: keycloak
systems:
  - code: keycloak
    name: Keycloak
    type: keycloak
    connection:
      baseUrl: https://idp.example.com
      realm: main
  - code: gitlab
    name: GitLab
    type: gitlab
    connection:
      baseUrl: https://git.example.com
      scope:
        groups: [team]
        projects: [team/app]
        usernamePrefix: pilot-
`,
    },
  );
  await syncTargetSystems(db, config.systems);
  const system = await db
    .selectFrom("target_system")
    .select("id")
    .where("code", "=", "gitlab")
    .executeTakeFirstOrThrow();
  const accounts = [
    { id: "1", login: "pilot-alice", level: "developer" },
    { id: "2", login: "pilot-bob", level: "developer" },
    { id: "3", login: "pilot-carol", level: "maintainer" },
    { id: "4", login: "outside", level: "maintainer" },
  ];
  const objects: ExternalObject[] = [
    ...["group:team", "project:team/app", "group:team/child"].map((path) => ({
      kind: "group" as const,
      externalId: path,
      name: path,
      attrs: {},
    })),
    ...accounts.map((account) => ({
      kind: "account" as const,
      externalId: account.id,
      name: account.login,
      attrs: { login: account.login, email: `${account.login}@example.com`, enabled: true },
    })),
  ];
  const members: ExternalMember[] = accounts.map((account) => ({
    account: { externalId: account.id, login: account.login },
    attrs: { accessLevel: account.level },
  }));
  await applySystemSnapshot(db, {
    systemId: system.id,
    systemCode: "gitlab",
    identitySystemCode: "keycloak",
    objects,
    membersByGroup: new Map([
      ["group:team", members],
      ["project:team/app", members],
    ]),
    clock,
  });
  const options = {
    config,
    clock,
    schemas: { gitlab: { type: "gitlab", capabilities: [], externalRef: externalRefSchema } },
  };
  const preview = await previewGroupImport(db, actor, "gitlab", options);
  expect(preview.groups.map((group) => group.path)).toEqual(["group:team", "project:team/app"]);
  expect(preview.groups[0]).toMatchObject({ suggestedAccessLevel: "developer" });
  const result = await applyGroupImport(
    db,
    actor,
    {
      system: "gitlab",
      paths: ["group:team", "project:team/app"],
      accessLevels: { "project:team/app": "maintainer" },
    },
    options,
  );
  expect(result.created).toBe(2);
  const rows = await db
    .selectFrom("entitlement")
    .select(["id", "external_ref"])
    .where("system_id", "=", system.id)
    .orderBy("id")
    .execute();
  expect(rows.map((row) => row.external_ref)).toEqual([
    { object: "group:team", accessLevel: "developer" },
    { object: "project:team/app", accessLevel: "maintainer" },
  ]);
  expect(
    (
      await applyGroupImport(
        db,
        actor,
        { system: "gitlab", paths: ["group:team", "project:team/app"] },
        options,
      )
    ).skipped,
  ).toBe(2);
  const ids = rows.map((row) => Number(row.id));
  const imported = await applyMemberImport(db, actor, ids, options);
  expect(imported.created).toBe(3);
  expect(imported.orphans).toHaveLength(3);
  expect((await applyMemberImport(db, actor, ids, options)).created).toBe(0);

  await applySystemSnapshot(db, {
    systemId: system.id,
    systemCode: "gitlab",
    identitySystemCode: "keycloak",
    objects,
    membersByGroup: new Map([
      ["group:team", members.filter((member) => ["1", "2"].includes(member.account.externalId))],
      ["project:team/app", members.filter((member) => member.account.externalId === "3")],
    ]),
    clock,
  });
  await db
    .updateTable("entitlement")
    .set({ reconcile_mode: "observe" })
    .where("system_id", "=", system.id)
    .execute();
  expect(await runSystemReconcile(db, system.id, { clock, ceiling: "observe" })).toMatchObject({
    status: "done",
    entitlementsChecked: 2,
    extraFound: 0,
    missingFound: 0,
  });
});
