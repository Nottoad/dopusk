import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getContext, isEmailAboutRequest, standSummary, standUp, withStandApiPort } from "./stand";

const FIXTURE_CLIENT = {
  redirectUris: ["http://localhost:3000/*", "http://127.0.0.1:3000/*"],
  webOrigins: ["http://localhost:3000", "http://127.0.0.1:3000"],
};

describe("stand sign-in client", () => {
  it("allows the overridden API port next to the fixture ports", () => {
    expect(withStandApiPort(FIXTURE_CLIENT, "18080")).toEqual({
      redirectUris: [
        "http://localhost:3000/*",
        "http://127.0.0.1:3000/*",
        "http://localhost:18080/*",
        "http://127.0.0.1:18080/*",
      ],
      webOrigins: [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:18080",
        "http://127.0.0.1:18080",
      ],
    });
  });

  it("is idempotent and keeps unrelated entries", () => {
    const once = withStandApiPort(
      { redirectUris: ["https://panel.example.com/*"], webOrigins: [] },
      "18080",
    );
    expect(withStandApiPort(once, "18080")).toEqual(once);
    expect(once.redirectUris).toContain("https://panel.example.com/*");
  });
});

interface ComposeConfig {
  services: Record<
    string,
    { environment?: Record<string, string>; ports?: Array<{ published?: string }> }
  >;
}

const STAND_ENV_KEYS = [
  "DOPUSK_STAND_API_PORT",
  "DOPUSK_STAND_KC_PORT",
  "DOPUSK_STAND_SKIP_BUILD",
] as const;

describe("stand up on an overridden API port", () => {
  const saved = new Map<string, string | undefined>();

  beforeEach(() => {
    for (const key of STAND_ENV_KEYS) saved.set(key, process.env[key]);
    process.env.DOPUSK_STAND_API_PORT = "18080";
    process.env.DOPUSK_STAND_KC_PORT = "18081";
    delete process.env.DOPUSK_STAND_SKIP_BUILD;
  });

  afterEach(() => {
    for (const key of STAND_ENV_KEYS) {
      const value = saved.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("tells Compose and the Keycloak sign-in client the same port", async () => {
    // `docker compose config` interpolates the file like `up` would, without a daemon.
    let compose: ComposeConfig | undefined;
    const run = (cmd: string[], options: { env?: Record<string, string | undefined> } = {}) => {
      const upAt = cmd.indexOf("up");
      if (cmd[1] === "compose" && upAt !== -1) {
        const resolved = Bun.spawnSync([...cmd.slice(0, upAt), "config", "--format", "json"], {
          env: options.env ?? process.env,
          stdout: "pipe",
          stderr: "pipe",
        });
        expect(resolved.exitCode).toBe(0);
        compose = JSON.parse(resolved.stdout.toString());
      }
      return { exitCode: 0, stdout: "", stderr: "" };
    };

    const keycloak = "http://127.0.0.1:18081";
    const clientUrl = `${keycloak}/admin/realms/dopusk-test/clients`;
    const updates: Array<{ redirectUris: string[]; webOrigins: string[] }> = [];
    const { preconnect } = globalThis.fetch;
    const fakeFetch = Object.assign(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url === `${keycloak}/realms/master/protocol/openid-connect/token`) {
          return Response.json({ access_token: "admin-token" });
        }
        if (url === `${clientUrl}?clientId=dopusk-web`) {
          return Response.json([{ id: "web-1", ...FIXTURE_CLIENT }]);
        }
        if (url === `${clientUrl}/web-1` && init?.method === "PUT") {
          updates.push(JSON.parse(String(init.body)));
          return new Response(null, { status: 204 });
        }
        if (url === "http://127.0.0.1:18080/readyz") {
          return Response.json({ status: "ready" });
        }
        throw new Error(`Unexpected request in stand test: ${url}`);
      },
      { preconnect },
    );
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(fakeFetch);
    const logSpy = spyOn(console, "log").mockImplementation(() => {});
    try {
      await standUp(getContext(), run);
      expect(logSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
      logSpy.mockRestore();
    }

    const api = compose?.services.api;
    const worker = compose?.services.worker;
    expect(api?.ports?.map((port) => port.published)).toContain("18080");
    const appBaseUrl = api?.environment?.DOPUSK_APP_BASE_URL;
    expect(appBaseUrl).toBe("http://localhost:18080");
    expect(worker?.environment?.DOPUSK_APP_BASE_URL).toBe(appBaseUrl);

    // The browser follows the issuer Keycloak reports, so it has to be the published port.
    const keycloakService = compose?.services.keycloak;
    expect(keycloakService?.ports?.map((port) => port.published)).toContain("18081");
    expect(keycloakService?.environment?.KC_HOSTNAME).toBe("http://localhost:18081");
    expect(keycloakService?.environment?.KC_HOSTNAME_BACKCHANNEL_DYNAMIC).toBe("true");

    expect(updates).toHaveLength(1);
    expect(updates[0]?.redirectUris).toContain(`${appBaseUrl}/*`);
    expect(updates[0]?.webOrigins).toContain(appBaseUrl ?? "");
    expect(updates[0]?.redirectUris).toContain("http://localhost:3000/*");
  });
});

describe("dopusk email of the stand smoke check", () => {
  const mail = (id: number) =>
    `Request submitted\nhttp://localhost:3000/requests/${id}\nOpen the request.`;

  it("accepts the email that links to the request", () => {
    expect(isEmailAboutRequest(mail(5), 5)).toBe(true);
  });

  it("rejects a stale email of another request, including one that shares a digit prefix", () => {
    expect(isEmailAboutRequest(mail(4), 5)).toBe(false);
    expect(isEmailAboutRequest(mail(50), 5)).toBe(false);
    expect(isEmailAboutRequest("no links here", 5)).toBe(false);
  });
});

describe("stand up summary", () => {
  const fixture = JSON.parse(
    readFileSync(resolve(import.meta.dir, "../deploy/compose/keycloak/realm-fixture.json"), "utf8"),
  ) as { users: Array<{ username: string; credentials: Array<{ value: string }> }> };

  it("points at the published ports and names the next step", () => {
    const summary = standSummary({
      ...getContext(),
      apiPort: "18080",
      kcPort: "18081",
      mailpitPort: "18025",
    });
    expect(summary.includes("http://localhost:18080\n")).toBe(true);
    expect(summary.includes("http://localhost:18081/realms/dopusk-test\n")).toBe(true);
    expect(summary.includes("http://localhost:18025\n")).toBe(true);
    expect(summary.includes("bun run stand:seed")).toBe(true);
    expect(summary.includes(":3000")).toBe(false);
  });

  it("lists every account of the realm fixture with its password", () => {
    const summary = standSummary(getContext());
    expect(fixture.users.length).toBeGreaterThan(0);
    for (const user of fixture.users) {
      expect(summary.includes(`  ${user.username} `)).toBe(true);
      for (const credential of user.credentials) {
        expect(summary.includes(`is ${credential.value}:`)).toBe(true);
      }
    }
  });
});
