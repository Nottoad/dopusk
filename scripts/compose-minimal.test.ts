import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";

interface ComposeService {
  read_only?: boolean;
  security_opt?: string[];
  cap_drop?: string[];
  tmpfs?: string[];
  mem_limit?: string | number;
  image?: string;
  healthcheck?: { test?: string[] };
  depends_on?: Record<string, { condition: string }>;
  configs?: Array<{ source: string }>;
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

function render(composeFile: string, envFile?: string): ComposeModel {
  const resolved = Bun.spawnSync(
    [
      "docker",
      "compose",
      "-f",
      composeFile,
      ...(envFile ? ["--env-file", envFile] : []),
      "config",
      "--format",
      "json",
    ],
    { env: { ...process.env, ...ENV }, stdout: "pipe", stderr: "pipe" },
  );
  expect(resolved.exitCode).toBe(0);
  return JSON.parse(resolved.stdout.toString());
}

const minimal = render(COMPOSE_FILE);
const full = render(
  resolve(import.meta.dir, "../deploy/compose/full/compose.yaml"),
  resolve(import.meta.dir, "../deploy/compose/full/.env.example"),
);

describe("minimal Compose hardening", () => {
  const { configs, services } = minimal;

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

describe("full Compose hardening", () => {
  const { configs, services } = full;

  for (const name of ["api", "worker", "migrate", "keycloak-setup"]) {
    it(`${name} runs with a read-only root and no inline config mounts`, () => {
      const service = services[name];
      expect(service?.read_only).toBe(true);
      expect(service?.security_opt).toContain("no-new-privileges:true");
      expect(service?.cap_drop).toEqual(["ALL"]);
      expect(service?.tmpfs).toContain("/tmp");
      for (const config of service?.configs ?? []) {
        expect(configs[config.source]?.file).toBeDefined();
      }
    });
  }
});

describe("Compose resource limits", () => {
  for (const name of ["api", "worker", "migrate"]) {
    it(`${name} has a memory ceiling in both stacks`, () => {
      expect(Number(minimal.services[name]?.mem_limit)).toBeGreaterThan(0);
      expect(Number(full.services[name]?.mem_limit)).toBeGreaterThan(0);
    });
  }
});

describe("full Compose observability", () => {
  for (const name of ["prometheus", "grafana"]) {
    it(`${name} uses a pinned image and has a health probe`, () => {
      const service = full.services[name];
      expect(service?.image).toMatch(/@sha256:[0-9a-f]{64}$/);
      expect(service?.healthcheck?.test?.length).toBeGreaterThan(0);
    });
  }

  it("starts Grafana after Prometheus is healthy", () => {
    expect(full.services.grafana?.depends_on?.prometheus?.condition).toBe("service_healthy");
  });
});
