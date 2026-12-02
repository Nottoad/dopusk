import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import {
  type AgentCredentialStore,
  AUDIT_ACTION,
  registerAgentCredential,
  revokeAgentCredential,
  type UserActor,
} from "../../src/index";

describe("agent credential administration", () => {
  const clock = new ManualClock("2026-07-01T10:00:00.000Z");
  const operator = { kind: "system", login: "cli" } as const;
  const scopes = ["mcp:read"] as const;
  let tdb: TestDatabase;
  let person: UserActor;
  const store: AgentCredentialStore = {
    insert: async (trx, credential) => {
      await trx
        .insertInto("setting")
        .values({ key: credential.id, value: JSON.stringify(credential.digest) })
        .execute();
    },
    revoke: async (trx, id) => {
      const state = await trx
        .updateTable("setting")
        .set({ value: JSON.stringify("revoked") })
        .where("key", "=", id)
        .returning("key")
        .executeTakeFirst();
      return state
        ? { id, personId: person.personId, scopes, expiresAt: new Date("2026-07-31T10:00:00.000Z") }
        : null;
    },
  };
  const options = { clock, store };

  function credentialInput() {
    return {
      personId: person.personId,
      token: `dpsk_ag_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url")}`,
      scopes,
      ttlDays: 30,
    };
  }

  beforeAll(async () => {
    tdb = await createTestDatabase();
    const { id } = await tdb.appDb
      .insertInto("person")
      .values({ login: "credential-holder", full_name: "Credential Holder", status: "active" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const { id: userId } = await tdb.appDb
      .insertInto("auth_user")
      .values({
        id: crypto.randomUUID(),
        person_id: id,
        email: "holder@example.com",
        name: "Credential Holder",
        locale: "en",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    person = {
      kind: "user",
      personId: Number(id),
      userId,
      login: "credential-holder",
      role: "user",
    };
  });

  afterAll(async () => {
    await tdb?.stop();
  });

  it("denies registration and revocation without operator permissions", async () => {
    const denied = { code: "forbidden", details: { reason: "admin_required" } };
    await expect(
      registerAgentCredential(tdb.appDb, person, credentialInput(), options),
    ).rejects.toMatchObject(denied);
    await expect(
      revokeAgentCredential(
        tdb.appDb,
        {
          kind: "agent",
          agentId: "fixture",
          login: person.login,
          personId: person.personId,
          role: "admin",
        },
        crypto.randomUUID(),
        options,
      ),
    ).rejects.toMatchObject(denied);
  });

  it("records the operator and credential metadata on both writes", async () => {
    const input = credentialInput();
    const { id, expiresAt } = await registerAgentCredential(tdb.appDb, operator, input, options);
    const stored = await tdb.appDb
      .selectFrom("setting")
      .select("value")
      .where("key", "=", id)
      .executeTakeFirstOrThrow();
    expect(typeof stored.value === "string" && /^[0-9a-f]{64}$/.test(stored.value)).toBe(true);

    await revokeAgentCredential(tdb.appDb, operator, id, options);
    const entries = await tdb.appDb
      .selectFrom("audit_event")
      .select(["actor_kind", "actor_login", "details"])
      .where("action", "=", AUDIT_ACTION.CLI_COMMAND_EXECUTED)
      .orderBy("id")
      .execute();
    const events = entries.filter(({ details }) => JSON.stringify(details).includes(id));
    const details = {
      credentialId: id,
      personId: person.personId,
      scopes: [...scopes],
      expiresAt: expiresAt.toISOString(),
    };
    expect(JSON.stringify(events).includes(input.token)).toBe(false);
    expect(events).toEqual([
      {
        actor_kind: "system",
        actor_login: "cli",
        details: { command: "mcp register-token", ...details },
      },
      {
        actor_kind: "system",
        actor_login: "cli",
        details: { command: "mcp revoke-token", ...details },
      },
    ]);
  });

  it("rolls back the port write when the audit event cannot be built", async () => {
    const { id } = await registerAgentCredential(tdb.appDb, operator, credentialInput(), options);
    await expect(
      revokeAgentCredential(tdb.appDb, operator, id, {
        clock,
        store: {
          ...store,
          revoke: async (...args) => {
            const credential = await store.revoke(...args);
            return credential && { ...credential, expiresAt: new Date(Number.NaN) };
          },
        },
      }),
    ).rejects.toBeInstanceOf(RangeError);
    const stored = await tdb.appDb
      .selectFrom("setting")
      .select("value")
      .where("key", "=", id)
      .executeTakeFirstOrThrow();
    expect(stored.value).not.toBe("revoked");
  });
});
