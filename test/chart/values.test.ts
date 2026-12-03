import { describe, expect, it } from "bun:test";

// Renders the chart with the installed helm; run with `bun test test/chart`.
const CHART = new URL("../../deploy/chart", import.meta.url).pathname;

type Values = Record<string, unknown>;

const PEERS = {
  api: {
    database: { podSelector: { matchLabels: { "app.kubernetes.io/name": "postgres" } } },
    idp: { ipBlock: { cidr: "198.51.100.10/32" } },
  },
  worker: {
    database: { podSelector: { matchLabels: { "app.kubernetes.io/name": "postgres" } } },
  },
  migrate: {
    database: { podSelector: { matchLabels: { "app.kubernetes.io/name": "postgres" } } },
  },
};

function helm(values: Values) {
  const res = Bun.spawnSync(["helm", "template", "dopusk", CHART, "-f", "-"], {
    stdin: new TextEncoder().encode(JSON.stringify({ networkPolicy: PEERS, ...values })),
    stdout: "pipe",
    stderr: "pipe",
  });
  return { code: res.exitCode, stdout: res.stdout.toString(), stderr: res.stderr.toString() };
}

describe("chart: values schema config wiring", () => {
  it("rejects outbox.retryWindow", () => {
    const res = helm({ outbox: { retryWindow: "1h" } });
    expect(res.code).not.toBe(0);
  });

  it("rejects systems lacking their connector's expected secret key or using unknown secret keys", () => {
    const keycloakMissing = helm({
      systems: [
        {
          code: "keycloak",
          name: "Keycloak",
          type: "keycloak",
          connection: { baseUrl: "https://idp.example.com", realm: "main", clientId: "dopusk" },
          secrets: {},
        },
      ],
    });
    expect(keycloakMissing.code).not.toBe(0);

    const keycloakWrongKey = helm({
      systems: [
        {
          code: "keycloak",
          name: "Keycloak",
          type: "keycloak",
          connection: { baseUrl: "https://idp.example.com", realm: "main", clientId: "dopusk" },
          secrets: { tokenEnv: "KC_SECRET" },
        },
      ],
    });
    expect(keycloakWrongKey.code).not.toBe(0);

    const gitlabWrongKey = helm({
      systems: [
        {
          code: "gitlab",
          name: "GitLab",
          type: "gitlab",
          connection: { baseUrl: "https://git.example.com" },
          secrets: { adminTokenEnv: "GITLAB_ADMIN_TOKEN" },
        },
      ],
    });
    expect(gitlabWrongKey.code).not.toBe(0);
  });
});

describe("chart: migration failure diagnostics", () => {
  it("renders a migration Job that uses a separate Pod for each attempt", () => {
    const res = helm({ migrate: { backoffLimit: 1, ttlSecondsAfterFinished: 600 } });
    expect(res.code).toBe(0);
    const job = res.stdout
      .split(/^---$/m)
      .map(
        (part) =>
          Bun.YAML.parse(part.trim()) as {
            kind: string;
            metadata: { annotations?: Record<string, string> };
            spec: {
              backoffLimit: number;
              ttlSecondsAfterFinished: number;
              template: { spec: { restartPolicy: string } };
            };
          } | null,
      )
      .find((doc) => doc?.kind === "Job");
    expect(job?.spec.template.spec.restartPolicy).toBe("Never");
    expect(job?.spec.backoffLimit).toBe(1);
    expect(job?.spec.ttlSecondsAfterFinished).toBe(600);
    expect(job?.metadata.annotations?.["helm.sh/hook-delete-policy"]).toBe("before-hook-creation");
  });
});
