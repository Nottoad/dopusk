import { afterAll, beforeAll, expect, test } from "bun:test";
import { ConnectorSecretRejectedError } from "@dopusk/connector-kit";
import { runConnectorContract } from "@dopusk/connector-kit/testing";
import { startPostgres } from "@dopusk/testing";
import { Client } from "pg";
import { createPostgresConnector } from "../src/index";

const FIXTURE_PASSWORD = "connector-fixture";
const role = { object: "app_ro" };
const person = (login: string) => ({ login, fullName: "Example Person" });
const account = (externalId: string) => ({ externalId });
const permanent = (reason: string) => ({ kind: "permanent", reason });

let target: Awaited<ReturnType<typeof startPostgres>>;
let admin: Client;
let connector: ReturnType<typeof createPostgresConnector>;
let adminRole: string;

function urlFor(username: string, password = FIXTURE_PASSWORD): string {
  const url = new URL(target.url);
  url.username = username;
  url.password = password;
  return url.href;
}

function createConnector(connection: Record<string, unknown> = {}, urlEnv = urlFor("dopusk_conn")) {
  return createPostgresConnector({
    connection: {
      roles: ["app_ro"],
      protectedAccounts: ["protected_user"],
      ...connection,
    },
    secrets: { urlEnv },
  });
}

beforeAll(async () => {
  target = await startPostgres();
  adminRole = new URL(target.url).username;
  admin = new Client({ connectionString: target.url });
  await admin.connect();
  await admin.query(`
    CREATE TABLE example (value integer);
    CREATE ROLE app_ro NOLOGIN;
    GRANT SELECT ON example TO app_ro;
    CREATE ROLE outside_role NOLOGIN;
    CREATE ROLE dopusk_conn LOGIN CREATEROLE PASSWORD '${FIXTURE_PASSWORD}';
    GRANT app_ro, outside_role TO dopusk_conn WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
    GRANT pg_signal_backend TO dopusk_conn WITH INHERIT TRUE, SET FALSE;
    CREATE ROLE existing_user LOGIN;
    CREATE ROLE protected_user LOGIN;
    CREATE ROLE privileged_user LOGIN CREATEDB;
    CREATE ROLE team_group NOLOGIN;
    CREATE ROLE other_group NOLOGIN;
    GRANT app_ro TO team_group;
  `);
  connector = createConnector();
});

afterAll(async () => {
  try {
    await admin?.end();
  } finally {
    await target?.stop();
  }
});

let nextContractId = 0;
runConnectorContract(
  async () => {
    const id = ++nextContractId;
    const object = `contract_role_${id}`;
    const externalId = `contract_user_${id}`;
    await admin.query(`
    CREATE ROLE ${object} NOLOGIN;
    GRANT ${object} TO dopusk_conn WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
    CREATE ROLE ${externalId} LOGIN;
  `);
    return {
      connector: createConnector({ roles: [object] }),
      ref: { object },
      account: { externalId },
      missingRef: { object: "unlisted_role" },
      missingAccount: { externalId: "missing_account" },
    };
  },
  { unlistedObjectReason: "role_missing", paginated: false },
);

async function directGrantors(group: string, member: string): Promise<string[]> {
  const { rows } = await admin.query<{ grantor: string }>(
    `SELECT grantor.rolname AS grantor
     FROM pg_auth_members m
     JOIN pg_roles target ON target.oid = m.roleid
     JOIN pg_roles member ON member.oid = m.member
     JOIN pg_roles grantor ON grantor.oid = m.grantor
     WHERE target.rolname = $1 AND member.rolname = $2
     ORDER BY grantor.rolname`,
    [group, member],
  );
  return rows.map(({ grantor }) => grantor);
}

test("reports the server version and snapshots only configured groups and their direct members", async () => {
  expect(connector.describe().externalRef.safeParse({ object: "outside_role" }).success).toBe(
    false,
  );
  expect((await connector.check()).version).toMatch(/^18\.6\b/);
  const objects = await connector.listObjects();
  expect(
    objects.filter(({ kind }) => kind === "group").map(({ externalId }) => externalId),
  ).toEqual(["app_ro"]);
  expect(objects).toContainEqual({
    kind: "account",
    externalId: "dopusk_conn",
    name: "dopusk_conn",
    attrs: { login: "dopusk_conn", canLogin: true, managed: false, tokenAccount: true },
  });
  expect(objects).toContainEqual({
    kind: "account",
    externalId: "team_group",
    name: "team_group",
    attrs: { login: "team_group", canLogin: false, managed: false },
  });
  expect(await connector.listMembers(role.object)).toContainEqual({
    account: { externalId: "team_group", login: "team_group" },
    attrs: { grantor: adminRole, canLogin: false },
  });
});

test("connection check finds missing, unsafe and unadministrable roles and warns on write access", async () => {
  await admin.query(`
    CREATE ROLE app_write NOLOGIN;
    GRANT UPDATE (value) ON example TO app_write;
    GRANT app_write TO dopusk_conn WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
    CREATE ROLE unsafe_middle NOLOGIN;
    GRANT pg_write_all_data TO unsafe_middle;
    CREATE ROLE unsafe_outer NOLOGIN;
    GRANT unsafe_middle TO unsafe_outer;
    GRANT unsafe_outer TO dopusk_conn WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
    CREATE ROLE unadministrable NOLOGIN;
    CREATE ROLE login_group LOGIN;
  `);
  const checked = createConnector({
    roles: ["app_write", "unsafe_outer", "unadministrable", "login_group", "missing_group"],
  });
  const { missingPermissions, warnings } = await checked.check();
  expect(missingPermissions).toEqual([
    "Existing unprivileged NOLOGIN group role: unsafe_outer",
    "ADMIN OPTION on PostgreSQL role: unadministrable",
    "Existing unprivileged NOLOGIN group role: login_group",
    "Existing unprivileged NOLOGIN group role: missing_group",
  ]);
  expect(warnings).toContain("PostgreSQL role has write privileges in this database: app_write");
  await expect(
    checked.grant(account("existing_user"), { object: "unsafe_outer" }),
  ).rejects.toMatchObject(permanent("system_denied"));
  expect(await directGrantors("unsafe_outer", "existing_user")).toEqual([]);
});

test.each(["INHERIT", "SET"])(
  "reports a connector that can use the access role via %s",
  async (option) => {
    await admin.query(`GRANT app_ro TO dopusk_conn WITH ${option} TRUE`);
    try {
      expect((await connector.check()).missingPermissions).toContain(
        "INHERIT FALSE and SET FALSE on PostgreSQL role: app_ro",
      );
      await expect(connector.grant(account("existing_user"), role)).rejects.toMatchObject(
        permanent("system_denied"),
      );
      expect(await directGrantors(role.object, "existing_user")).toEqual([]);
    } finally {
      await admin.query("GRANT app_ro TO dopusk_conn WITH INHERIT FALSE, SET FALSE");
    }
  },
);

test("maps rejected credentials to the shared credential error and omits the connection URL", async () => {
  const rejected = createConnector({}, urlFor("dopusk_conn", "invalid-fixture"));
  await expect(rejected.check()).rejects.toBeInstanceOf(ConnectorSecretRejectedError);
  await expect(rejected.listObjects()).rejects.toMatchObject({
    ...permanent("system_denied"),
    message: "PostgreSQL rejected the connection credentials (28P01)",
  });
});

test("creates one lowercase passwordless role and grants membership without ADMIN or SET", async () => {
  const [{ account: created, result }, repeat] = await Promise.all([
    connector.ensureAccount(person("Personal.User")),
    connector.ensureAccount(person("personal.user")),
  ]);
  expect(created).toEqual({ externalId: "personal.user", login: "personal.user" });
  expect(repeat.account).toEqual(created);
  expect([result, repeat.result].sort()).toEqual(["already", "changed"]);
  const { rows } = await admin.query(
    `SELECT rolcanlogin, rolpassword IS NULL AS passwordless,
            shobj_description(oid, 'pg_authid') AS marker
     FROM pg_authid WHERE rolname = $1`,
    [created.externalId],
  );
  expect(rows).toEqual([{ rolcanlogin: true, passwordless: true, marker: "managed by dopusk" }]);
  await connector.grant(created, role);
  expect(await connector.listMembers(role.object)).toContainEqual({
    account: created,
    attrs: { grantor: "dopusk_conn", canLogin: true },
  });
  const membership = await admin.query<{
    admin_option: boolean;
    inherit_option: boolean;
    set_option: boolean;
  }>(
    `SELECT m.admin_option, m.inherit_option, m.set_option
     FROM pg_auth_members m
     JOIN pg_roles r ON r.oid = m.roleid
     JOIN pg_roles member ON member.oid = m.member
     WHERE r.rolname = $1 AND member.rolname = $2`,
    [role.object, created.externalId],
  );
  expect(membership.rows).toEqual([
    { admin_option: false, inherit_option: true, set_option: false },
  ]);
});

test("rejects out-of-scope grants and revocations even when the connector has SQL permission", async () => {
  const outside = { object: "outside_role" };
  await expect(connector.grant(account("existing_user"), outside)).rejects.toMatchObject(
    permanent("role_missing"),
  );
  expect(await directGrantors(outside.object, "existing_user")).toEqual([]);
  const service = new Client({ connectionString: urlFor("dopusk_conn") });
  await service.connect();
  try {
    await service.query("GRANT outside_role TO existing_user");
    await expect(connector.revoke(account("existing_user"), outside)).rejects.toMatchObject(
      permanent("role_missing"),
    );
    expect(await directGrantors(outside.object, "existing_user")).toEqual(["dopusk_conn"]);
  } finally {
    await service.end();
  }
});

test("rejects protected and privileged accounts, NOLOGIN groups and malformed names", async () => {
  const protectedNames = ["protected_user", "privileged_user", "dopusk_conn"];
  for (const name of protectedNames) {
    const before = await directGrantors(role.object, name);
    await expect(connector.grant(account(name), role)).rejects.toMatchObject(
      permanent("protected_account"),
    );
    await expect(connector.disableAccount(account(name))).rejects.toMatchObject(
      permanent("protected_account"),
    );
    expect(await directGrantors(role.object, name)).toEqual(before);
  }
  const { rows } = await admin.query<{ rolcanlogin: boolean }>(
    "SELECT rolcanlogin FROM pg_roles WHERE rolname = ANY($1::name[])",
    [protectedNames],
  );
  expect(rows).toEqual(protectedNames.map(() => ({ rolcanlogin: true })));
  await expect(connector.grant(account("other_group"), role)).rejects.toMatchObject(
    permanent("protected_account"),
  );
  expect(await directGrantors(role.object, "other_group")).toEqual([]);
  const invalid = "invalid name";
  await expect(connector.ensureAccount(person(invalid))).rejects.toMatchObject(
    permanent("unknown"),
  );
  await expect(connector.grant(account(invalid), role)).rejects.toMatchObject(permanent("unknown"));
  expect((await admin.query("SELECT FROM pg_roles WHERE rolname = $1", [invalid])).rowCount).toBe(
    0,
  );
});

test("keeps an unmarked name collision untouched unless adoption is enabled", async () => {
  await expect(connector.ensureAccount(person("Existing_User"))).rejects.toMatchObject(
    permanent("protected_account"),
  );
  const adopting = createConnector({ adoptExisting: true });
  await expect(adopting.ensureAccount(person("Existing_User"))).resolves.toEqual({
    result: "already",
    account: { externalId: "existing_user", login: "existing_user" },
  });
  const { rows } = await admin.query(
    "SELECT rolcanlogin, shobj_description(oid, 'pg_authid') AS marker FROM pg_roles WHERE rolname = 'existing_user'",
  );
  expect(rows).toEqual([{ rolcanlogin: true, marker: null }]);
});

test("revocation commits removal of the connector's grant and reports any remaining grantor", async () => {
  const { account: member } = await connector.ensureAccount(person("shared_user"));
  await connector.grant(member, role);
  await admin.query("GRANT app_ro TO shared_user");
  expect(await directGrantors(role.object, member.externalId)).toEqual(
    ["dopusk_conn", adminRole].sort(),
  );
  const remaining = {
    ...permanent("system_denied"),
    message: expect.stringContaining(`outside dopusk by ${adminRole}`),
  };
  await expect(connector.revoke(member, role)).rejects.toMatchObject(remaining);
  expect(await directGrantors(role.object, member.externalId)).toEqual([adminRole]);
  await expect(connector.revoke(member, role)).rejects.toMatchObject(remaining);
  await expect(connector.grant(member, role)).resolves.toEqual({ result: "already" });
  expect(await directGrantors(role.object, member.externalId)).toEqual([adminRole]);
});

test("revokes its own grants after an account becomes privileged or protected", async () => {
  const { account: privileged } = await connector.ensureAccount(person("promoted_user"));
  const { account: protectedMember } = await connector.ensureAccount(person("newly_protected"));
  await connector.grant(privileged, role);
  await connector.grant(protectedMember, role);
  await admin.query("ALTER ROLE promoted_user CREATEDB");
  const protecting = createConnector({ protectedAccounts: [protectedMember.externalId] });

  await expect(connector.revoke(privileged, role)).resolves.toEqual({ result: "changed" });
  await expect(protecting.revoke(protectedMember, role)).resolves.toEqual({ result: "changed" });
  expect(await directGrantors(role.object, privileged.externalId)).toEqual([]);
  expect(await directGrantors(role.object, protectedMember.externalId)).toEqual([]);
});

test.each(["LOGIN", "NOLOGIN"])(
  "disable terminates active sessions starting from %s",
  async (initial) => {
    const name = initial === "LOGIN" ? "session_user" : "disabled_session_user";
    const { account: member } = await connector.ensureAccount(person(name));
    await admin.query(`ALTER ROLE "${name}" PASSWORD '${FIXTURE_PASSWORD}'`);
    const session = new Client({ connectionString: urlFor(name) });
    session.on("error", () => {});
    try {
      await session.connect();
      const readSessions = () =>
        admin.query("SELECT pid FROM pg_stat_activity WHERE usename = $1", [name]);
      expect((await readSessions()).rowCount).toBe(1);
      if (initial === "NOLOGIN") await admin.query(`ALTER ROLE "${name}" NOLOGIN`);
      await expect(connector.disableAccount(member)).resolves.toEqual({
        result: initial === "LOGIN" ? "changed" : "already",
      });
      expect((await readSessions()).rowCount).toBe(0);
      await expect(connector.disableAccount(member)).resolves.toEqual({ result: "already" });
      const { rows } = await admin.query("SELECT rolcanlogin FROM pg_roles WHERE rolname = $1", [
        name,
      ]);
      expect(rows).toEqual([{ rolcanlogin: false }]);
      expect(await connector.listObjects()).toContainEqual({
        kind: "account",
        externalId: name,
        name,
        attrs: { login: name, canLogin: false, managed: true },
      });
    } finally {
      await session.end();
    }
  },
);
