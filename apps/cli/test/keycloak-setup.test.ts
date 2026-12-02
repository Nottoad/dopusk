import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { keycloakSetup } from "../src/keycloak-setup/command";
import { ADMIN_PASSWORD_ENV, ADMIN_USER_ENV, BASE_URL_ENV } from "../src/keycloak-setup/config";
import { type FetchLike, readOnlyFetch } from "../src/keycloak-setup/keycloak-http";

const PASSWORD = "test-admin-password-value";
const BASE_URL = "http://keycloak.example.invalid:8080";
const ENV = {
  [BASE_URL_ENV]: BASE_URL,
  [ADMIN_USER_ENV]: "setup-admin",
  [ADMIN_PASSWORD_ENV]: PASSWORD,
};
const YAML = `
realm: dopusk
serviceClientId: dopusk-service
protectedUsernames: [dopusk-admin, break-glass]
forbiddenRealmRoles: []
`;

function recorder(): { fetch: FetchLike; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return new Response("{}", { status: 500 });
    },
  };
}

async function refusal(yaml: string, env: Record<string, string | undefined> = ENV) {
  const double = recorder();
  const outcome = await keycloakSetup([], env, { yaml, fetch: double.fetch });
  return { outcome, calls: double.calls };
}

describe("keycloak:setup refusals", () => {
  test.each(["master", "Master", " MASTER "])(
    "the %p realm is refused before any call",
    async (realm) => {
      const { outcome, calls } = await refusal(
        YAML.replace("dopusk\n", `${JSON.stringify(realm)}\n`),
      );

      expect(outcome.exitCode).toBe(2);
      expect(outcome.lines.join("\n")).toContain("master realm");
      expect(calls).toEqual([]);
    },
  );

  test("an empty list of protected accounts is refused before any call", async () => {
    const { outcome, calls } = await refusal(YAML.replace("[dopusk-admin, break-glass]", "[]"));

    expect(outcome.exitCode).toBe(2);
    expect(outcome.lines.join("\n")).toContain("protectedUsernames");
    expect(calls).toEqual([]);
  });

  test("a misspelled key is refused instead of silently ignored", async () => {
    const { outcome, calls } = await refusal(`${YAML}forbiddenRealmRole: [app-admin]\n`);

    expect(outcome.exitCode).toBe(2);
    expect(outcome.lines.join("\n")).toContain("forbiddenRealmRole");
    expect(calls).toEqual([]);
  });

  test("a missing administrator password is refused before any call", async () => {
    const { outcome, calls } = await refusal(YAML, { ...ENV, [ADMIN_PASSWORD_ENV]: undefined });

    expect(outcome.exitCode).toBe(2);
    expect(outcome.lines.join("\n")).toContain(ADMIN_PASSWORD_ENV);
    expect(calls).toEqual([]);
  });

  test("an unknown flag prints the usage and calls nothing", async () => {
    const double = recorder();

    const outcome = await keycloakSetup(["--force"], ENV, { yaml: YAML, fetch: double.fetch });

    expect(outcome.exitCode).toBe(2);
    expect(outcome.lines.join("\n")).toContain("Usage");
    expect(double.calls).toEqual([]);
  });
});

describe("keycloak:setup output", () => {
  test("a failure carries neither the password nor the address", async () => {
    const leaking: FetchLike = async (url) => {
      throw new Error(`connect failed for ${url} with password ${PASSWORD}`);
    };

    const outcome = await keycloakSetup([], ENV, { yaml: YAML, fetch: leaking });

    const output = outcome.lines.join("\n");
    expect(outcome.exitCode).toBe(1);
    expect(output).toContain("Failed");
    expect(output).not.toContain(PASSWORD);
    expect(output).not.toContain("example.invalid");
  });
});

describe("readOnlyFetch", () => {
  test("rejects a write to the Admin API and lets reads and sign-in through", async () => {
    const double = recorder();
    const guarded = readOnlyFetch(double.fetch);
    const admin = "http://kc.example.invalid/admin/realms/dopusk";
    const token = "http://kc.example.invalid/realms/master/protocol/openid-connect/token";

    await guarded(`${admin}/users`);
    await guarded(token, { method: "POST" });
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      await expect(guarded(`${admin}/groups`, { method })).rejects.toThrow("must not write");
    }

    expect(double.calls).toEqual([`GET ${admin}/users`, `POST ${token}`]);
  });
});

describe("dopusk keycloak-setup", () => {
  test("runs the setup without the configuration of dopusk", () => {
    const cliMain = join(import.meta.dir, "../src/main.ts");
    const setupFile = "/nonexistent/keycloak-setup.yaml";

    const proc = Bun.spawnSync(
      [
        "/usr/bin/env",
        "-i",
        `DOPUSK_KC_SETUP_CONFIG=${setupFile}`,
        process.execPath,
        "run",
        cliMain,
        "keycloak-setup",
        "--dry-run",
      ],
      { stdout: "pipe", stderr: "pipe" },
    );

    expect(proc.stdout.toString()).toContain(`Refused: cannot read the configuration ${setupFile}`);
    expect(proc.exitCode).toBe(2);
  });
});
