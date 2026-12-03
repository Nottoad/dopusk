import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";

interface ComposeService {
  read_only?: boolean;
  security_opt?: string[];
  cap_drop?: string[];
  tmpfs?: string[];
}

interface ComposeModel {
  configs: Record<string, { file?: string }>;
  services: Record<string, ComposeService>;
}

const COMPOSE_FILE = resolve(import.meta.dir, "../deploy/compose/minimal/compose.yaml");

// Fictional values for required Compose variables.
const ENV = {
  DOPUSK_VERSION: "test",
  DOPUSK_BOOTSTRAP_ADMIN: "admin@example.com",
  DOPUSK_AUTH_SECRET: "test-session-secret",
  DOPUSK_OIDC_CLIENT_SECRET: "test-oidc-secret",
  DOPUSK_KEYCLOAK_CLIENT_SECRET: "test-keycloak-secret",
  GITLAB_ADMIN_TOKEN: "test-gitlab-token",
  DOPUSK_DB_OWNER_PASSWORD: "test-owner-password",
  DOPUSK_DB_APP_PASSWORD: "test-app-password",
};

function render(): ComposeModel {
  const resolved = Bun.spawnSync(
    ["docker", "compose", "-f", COMPOSE_FILE, "config", "--format", "json"],
    { env: { ...process.env, ...ENV }, stdout: "pipe", stderr: "pipe" },
  );
  expect(resolved.exitCode).toBe(0);
  return JSON.parse(resolved.stdout.toString());
}

describe("minimal Compose hardening", () => {
  const { configs, services } = render();

  it("mounts the dopusk configuration from a file on the host", () => {
    expect(configs["dopusk-config"]?.file).toBe(
      resolve(import.meta.dir, "../deploy/compose/minimal/config.yaml"),
    );
  });

  for (const name of ["api", "worker", "migrate"]) {
    it(`${name} runs with a read-only root, no new privileges, no capabilities and a tmpfs /tmp`, () => {
      const service = services[name];
      expect({
        read_only: service?.read_only,
        security_opt: service?.security_opt,
        cap_drop: service?.cap_drop,
        tmpfs: service?.tmpfs,
      }).toEqual({
        read_only: true,
        security_opt: ["no-new-privileges:true"],
        cap_drop: ["ALL"],
        tmpfs: ["/tmp"],
      });
    });
  }
});
