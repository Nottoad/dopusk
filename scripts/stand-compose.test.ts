import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";

interface Port {
  host_ip?: string;
  published?: string;
  target?: number;
}

interface ComposeConfig {
  services: Record<string, { ports?: Port[] }>;
}

const COMPOSE_FILE = resolve(import.meta.dir, "../deploy/compose/docker-compose.dev.yml");

function renderDev(env: Record<string, string> = {}): ComposeConfig {
  const resolved = Bun.spawnSync(
    ["docker", "compose", "-f", COMPOSE_FILE, "--profile", "*", "config", "--format", "json"],
    { env: { ...process.env, ...env }, stdout: "pipe", stderr: "pipe" },
  );
  expect(resolved.exitCode).toBe(0);
  return JSON.parse(resolved.stdout.toString());
}

function publishedPorts(config: ComposeConfig): Array<{ service: string; port: Port }> {
  return Object.entries(config.services).flatMap(([service, { ports = [] }]) =>
    ports.map((port) => ({ service, port })),
  );
}

describe("developer stand published ports", () => {
  it("listens on loopback only, in every profile", () => {
    const ports = publishedPorts(renderDev());
    expect(ports.length).toBeGreaterThan(0);
    for (const { service, port } of ports) {
      expect(`${service}:${port.target}=${port.host_ip}`).toBe(
        `${service}:${port.target}=127.0.0.1`,
      );
    }
  });

  it("keeps the port overrides working and loopback-bound", () => {
    const ports = publishedPorts(
      renderDev({
        DOPUSK_STAND_PG_PORT: "15432",
        DOPUSK_STAND_KC_PORT: "18081",
        DOPUSK_STAND_API_PORT: "18080",
      }),
    );
    const published = (service: string, target: number) =>
      ports.find((entry) => entry.service === service && entry.port.target === target)?.port;
    expect(published("postgres", 5432)).toMatchObject({ published: "15432", host_ip: "127.0.0.1" });
    expect(published("keycloak", 8080)).toMatchObject({ published: "18081", host_ip: "127.0.0.1" });
    expect(published("api", 3000)).toMatchObject({ published: "18080", host_ip: "127.0.0.1" });
  });
});
