import { describe, expect, it } from "bun:test";

// Renders the chart with the installed helm; run with `bun test test/chart`.
const CHART = new URL("../../deploy/chart", import.meta.url).pathname;
const EXAMPLE_VALUES = new URL("../../deploy/examples/values.example.yaml", import.meta.url)
  .pathname;

interface Rule {
  from?: unknown[];
  to?: unknown[];
  ports?: Array<{ port: number }>;
}

interface Policy {
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  spec: { egress: Rule[]; ingress: Rule[]; podSelector: { matchLabels: Record<string, string> } };
}

type Values = Record<string, unknown>;

const DB_PEER = { podSelector: { matchLabels: { "app.kubernetes.io/name": "postgres" } } };
const IDP_PEER = { ipBlock: { cidr: "198.51.100.10/32" } };

const PEERS = {
  api: { database: DB_PEER, idp: IDP_PEER },
  worker: { database: DB_PEER },
  migrate: { database: DB_PEER },
};

function helm(values: Values, extraArgs: string[] = []) {
  const res = Bun.spawnSync(["helm", "template", "dopusk", CHART, "-f", "-", ...extraArgs], {
    stdin: new TextEncoder().encode(JSON.stringify(values)),
    stdout: "pipe",
    stderr: "pipe",
  });
  return { code: res.exitCode, stdout: res.stdout.toString(), stderr: res.stderr.toString() };
}

function documents(stdout: string): unknown[] {
  return stdout
    .split(/^---$/m)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => Bun.YAML.parse(part));
}

function policies(stdout: string): Policy[] {
  return (documents(stdout) as Policy[]).filter((doc) => doc.kind === "NetworkPolicy");
}

describe("chart: NetworkPolicy peers", () => {
  it("refuses to render without destinations for the database and the IdP", () => {
    const res = helm({});
    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain("networkPolicy.api.database needs a destination");
    expect(res.stderr).toContain("ipBlock.cidr");
  });

  it.each([
    ["api.database", { api: { ...PEERS.api, database: {} } }],
    ["api.idp", { api: { ...PEERS.api, idp: {} } }],
    ["worker.database", { ...PEERS, worker: { database: {} } }],
    ["migrate.database", { ...PEERS, migrate: { database: {} } }],
  ])("names %s when only that peer is missing", (key, networkPolicy) => {
    const res = helm({ networkPolicy: { ...PEERS, ...networkPolicy } });
    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain(`networkPolicy.${key} needs a destination`);
  });

  it("gives every database rule a destination once the peers are chosen", () => {
    const res = helm({ networkPolicy: PEERS });
    expect(res.code).toBe(0);
    const databaseRules = policies(res.stdout).flatMap((policy) =>
      policy.spec.egress
        .filter((rule) => rule.ports?.some((p) => p.port === 5432))
        .map((rule) => `${policy.metadata.name}:${(rule.to ?? []).length}`),
    );
    expect(databaseRules.sort()).toEqual([
      "dopusk-api:1",
      "dopusk-migrate-hook:1",
      "dopusk-worker:1",
    ]);
  });

  it("accepts the values of the installation example", () => {
    const res = helm({}, ["-f", EXAMPLE_VALUES]);
    expect(res.code).toBe(0);
    const api = policies(res.stdout).find((policy) => policy.metadata.name === "dopusk-api");
    const ports = api?.spec.egress.filter((rule) =>
      rule.ports?.some((p) => p.port === 5432 || p.port === 443),
    );
    expect(ports?.length).toBe(2);
    expect(ports?.every((rule) => (rule.to?.length ?? 0) > 0)).toBe(true);
  });

  it("keeps a deliberately wide rule possible, spelled out as 0.0.0.0/0", () => {
    const res = helm({
      networkPolicy: {
        ...PEERS,
        api: { database: DB_PEER, idp: { ipBlock: { cidr: "0.0.0.0/0" } } },
      },
    });
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("cidr: 0.0.0.0/0");
  });

  it("renders no NetworkPolicy when disabled, whatever the peers", () => {
    const res = helm({ networkPolicy: { enabled: false } });
    expect(res.code).toBe(0);
    expect(policies(res.stdout)).toEqual([]);
  });
});

describe("chart: NetworkPolicy ingress and migration", () => {
  it("creates the migration policy before the migration Job on install and upgrade", () => {
    const res = helm({ networkPolicy: PEERS });
    expect(res.code).toBe(0);
    const policy = policies(res.stdout).find((doc) =>
      doc.metadata.name.startsWith("dopusk-migrate"),
    );
    const job = (
      documents(res.stdout) as Array<{
        kind: string;
        metadata: { annotations: Record<string, string> };
        spec: { template: { metadata: { labels: Record<string, string> } } };
      }>
    ).find((doc) => doc.kind === "Job");
    expect(policy?.metadata.annotations?.["helm.sh/hook"]).toBe("pre-install,pre-upgrade");
    expect(Number(policy?.metadata.annotations?.["helm.sh/hook-weight"])).toBeLessThan(
      Number(job?.metadata.annotations["helm.sh/hook-weight"]),
    );
    expect(policy?.spec.podSelector.matchLabels).toEqual(job?.spec.template.metadata.labels);
  });

  it.each([
    ["with default metrics values", PEERS],
    ["without a metrics policy section", { ...PEERS, metrics: null }],
  ])("denies ingress %s", (_description, networkPolicy) => {
    const res = helm({ networkPolicy });
    expect(res.code).toBe(0);
    expect(
      policies(res.stdout)
        .filter(({ metadata }) => /-(api|worker)$/.test(metadata.name))
        .map(({ spec }) => spec.ingress),
    ).toEqual([[], []]);
  });

  it("opens only the port of each configured peer", () => {
    const gateway = {
      namespaceSelector: { matchLabels: { "kubernetes.io/metadata.name": "gateway-data" } },
    };
    const scraper = {
      namespaceSelector: { matchLabels: { "kubernetes.io/metadata.name": "monitoring" } },
    };
    const selected = helm({
      networkPolicy: {
        ...PEERS,
        api: { ...PEERS.api, ingress: { from: [gateway] } },
        metrics: { from: [scraper] },
      },
    });
    expect(selected.code).toBe(0);
    const metrics = { from: [scraper], ports: [{ protocol: "TCP", port: 9464 }] };
    const api = policies(selected.stdout).find(({ metadata }) => metadata.name === "dopusk-api");
    const worker = policies(selected.stdout).find(
      ({ metadata }) => metadata.name === "dopusk-worker",
    );
    expect(api?.spec.ingress).toEqual([
      { from: [gateway], ports: [{ protocol: "TCP", port: 3000 }] },
      metrics,
    ]);
    expect(worker?.spec.ingress).toEqual([metrics]);
  });
});
