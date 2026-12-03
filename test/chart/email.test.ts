import { describe, expect, it } from "bun:test";

// Renders the chart with the installed helm; run with `bun test test/chart`.
const CHART = new URL("../../deploy/chart", import.meta.url).pathname;
const SMTP_ENV = "DOPUSK_SMTP_PASSWORD";
const SMTP_USER_ENV = "DOPUSK_SMTP_USER";

interface EnvVar {
  name: string;
  valueFrom?: { secretKeyRef?: { name: string; key: string } };
}

interface Manifest {
  kind: string;
  metadata: { name: string };
  data?: Record<string, string>;
  stringData?: Record<string, string>;
  spec?: {
    template?: { spec?: { containers: Array<{ env?: EnvVar[] }> } };
    egress?: Array<{ ports?: Array<{ port: number }> }>;
  };
}

interface Rendered {
  text: string;
  manifests: Manifest[];
}

type Values = Record<string, unknown>;

const DB_PEER = { podSelector: { matchLabels: { "app.kubernetes.io/name": "postgres" } } };

const EMAIL_ON: Values = {
  notify: {
    email: {
      enabled: true,
      from: "dopusk <noreply@example.com>",
      smtp: { host: "smtp.example.com", port: 587, security: "starttls", user: "dopusk" },
    },
  },
  secrets: { worker: { smtp: { enabled: true } } },
  networkPolicy: {
    api: { database: DB_PEER, idp: { ipBlock: { cidr: "198.51.100.10/32" } } },
    migrate: { database: DB_PEER },
    worker: {
      database: DB_PEER,
      egress: [
        { ports: [443], ipBlock: { cidr: "198.51.100.0/24" } },
        { ports: [587], ipBlock: { cidr: "203.0.113.25/32" } },
      ],
    },
  },
};

const EMAIL_USER_ENV: Values = {
  notify: {
    email: {
      enabled: true,
      from: "noreply@example.com",
      smtp: { host: "smtp.example.com", userEnv: SMTP_USER_ENV },
    },
  },
  secrets: { worker: { smtp: { enabled: true } } },
};

function helm(values: Values): { code: number; stdout: string; stderr: string } {
  // These tests are not about the network policy, which needs explicit peers; see networkpolicy.test.ts.
  const effective =
    values.networkPolicy === undefined ? { ...values, networkPolicy: { enabled: false } } : values;
  const res = Bun.spawnSync(["helm", "template", "dopusk", CHART, "-f", "-"], {
    stdin: new TextEncoder().encode(JSON.stringify(effective)),
    stdout: "pipe",
    stderr: "pipe",
  });
  return { code: res.exitCode, stdout: res.stdout.toString(), stderr: res.stderr.toString() };
}

function render(values: Values): Rendered {
  const res = helm(values);
  if (res.code !== 0) throw new Error(`helm template failed: ${res.stderr}`);
  const manifests = res.stdout
    .split(/^---$/m)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => Bun.YAML.parse(part) as Manifest);
  return { text: res.stdout, manifests };
}

function find(rendered: Rendered, kind: string, name: string): Manifest {
  const found = rendered.manifests.find((m) => m.kind === kind && m.metadata.name === name);
  if (!found) throw new Error(`${kind}/${name} is not rendered`);
  return found;
}

function envOf(rendered: Rendered, kind: string, name: string): EnvVar[] {
  return find(rendered, kind, name).spec?.template?.spec?.containers[0]?.env ?? [];
}

interface ConfigYaml {
  notify: {
    channels: Array<{ name: string; adapter: string }>;
    routes: Record<string, string>;
    email?: {
      enabled: boolean;
      from: string;
      smtp: {
        host: string;
        port: number;
        security: string;
        user?: string;
        userEnv?: string;
        passwordEnv?: string;
      };
    };
  };
}

function configOf(rendered: Rendered): ConfigYaml {
  const yaml = find(rendered, "ConfigMap", "dopusk").data?.["config.yaml"];
  if (yaml === undefined) throw new Error("config.yaml is not rendered");
  return Bun.YAML.parse(yaml) as ConfigYaml;
}

describe("chart: email on", () => {
  const rendered = render(EMAIL_ON);

  it("renders notify.email in the config; the password variable is named, never the value", () => {
    expect(configOf(rendered).notify.email).toEqual({
      enabled: true,
      from: "dopusk <noreply@example.com>",
      smtp: {
        host: "smtp.example.com",
        port: 587,
        security: "starttls",
        user: "dopusk",
        passwordEnv: SMTP_ENV,
      },
    });
  });

  it("passes the password variable to the worker Deployment only", () => {
    expect(envOf(rendered, "Deployment", "dopusk-worker")).toContainEqual({
      name: SMTP_ENV,
      valueFrom: { secretKeyRef: { name: "dopusk-worker-secrets", key: SMTP_ENV } },
    });
    for (const [kind, name] of [
      ["Deployment", "dopusk-api"],
      ["Job", "dopusk-migrate"],
    ] as const) {
      expect(envOf(rendered, kind, name).map((e) => e.name)).not.toContain(SMTP_ENV);
    }
  });

  it("renders the configured egress rule of the relay", () => {
    const ports = find(rendered, "NetworkPolicy", "dopusk-worker")
      .spec?.egress?.flatMap((rule) => rule.ports ?? [])
      .map((p) => p.port);
    expect(ports).toContain(587);
  });

  it("follows envName, key and existingSecret", () => {
    const custom = render({
      ...EMAIL_ON,
      secrets: {
        worker: {
          smtp: {
            enabled: true,
            existingSecret: "mail-secrets",
            key: "relay-password",
            envName: "MAIL_RELAY_PASSWORD",
          },
        },
      },
    });
    expect(envOf(custom, "Deployment", "dopusk-worker")).toContainEqual({
      name: "MAIL_RELAY_PASSWORD",
      valueFrom: { secretKeyRef: { name: "mail-secrets", key: "relay-password" } },
    });
    expect(configOf(custom).notify.email?.smtp.passwordEnv).toBe("MAIL_RELAY_PASSWORD");
  });

  it("passes the configured SMTP user and password from the worker Secret only", () => {
    const rendered = render(EMAIL_USER_ENV);
    expect(configOf(rendered).notify.email?.smtp).toMatchObject({
      userEnv: SMTP_USER_ENV,
      passwordEnv: SMTP_ENV,
    });
    expect(configOf(rendered).notify.email?.smtp?.user).toBeUndefined();
    const credentials = [SMTP_USER_ENV, SMTP_ENV];
    for (const envName of credentials) {
      expect(envOf(rendered, "Deployment", "dopusk-worker")).toContainEqual({
        name: envName,
        valueFrom: { secretKeyRef: { name: "dopusk-worker-secrets", key: envName } },
      });
    }
    for (const [kind, name] of [
      ["Deployment", "dopusk-api"],
      ["Job", "dopusk-migrate"],
    ] as const) {
      expect(
        envOf(rendered, kind, name).filter((entry) => credentials.includes(entry.name)),
      ).toEqual([]);
    }
  });

  it("supports an SMTP user key with a different name in the relay Secret", () => {
    const rendered = render({
      ...EMAIL_USER_ENV,
      secrets: {
        worker: { smtp: { enabled: true, existingSecret: "mail-secrets", userKey: "relay-login" } },
      },
    });
    expect(envOf(rendered, "Deployment", "dopusk-worker")).toContainEqual({
      name: SMTP_USER_ENV,
      valueFrom: { secretKeyRef: { name: "mail-secrets", key: "relay-login" } },
    });
  });

  it("omits the password variable for a relay without authentication", () => {
    const open = render({
      notify: {
        email: {
          enabled: true,
          from: "noreply@example.com",
          smtp: { host: "relay.example.com", security: "none" },
        },
      },
    });
    expect(configOf(open).notify.email?.smtp).toEqual({
      host: "relay.example.com",
      port: 587,
      security: "none",
    });
    expect(envOf(open, "Deployment", "dopusk-worker").map((e) => e.name)).not.toContain(SMTP_ENV);
  });
});

describe("chart: email off", () => {
  it("renders nothing SMTP-related, even with the secret mapping enabled", () => {
    const rendered = render({
      secrets: { worker: { smtp: { enabled: true } } },
      notify: { email: { enabled: false, from: "noreply@example.com" } },
    });
    expect(rendered.text.toLowerCase()).not.toContain("smtp");
    expect(configOf(rendered).notify.email).toBeUndefined();
  });

  it("renders nothing SMTP-related with default values", () => {
    expect(render({}).text.toLowerCase()).not.toContain("smtp");
  });
});

describe("chart: notify channels and routes", () => {
  it("rejects a route to an unknown channel before installation", () => {
    const res = helm({
      notify: { channels: [{ name: "stand-log", adapter: "log" }], routes: { "*": "missing" } },
    });
    expect(res.code).not.toBe(0);
    expect(res.stderr).toContain('notify.routes["*"] references unknown channel "missing"');
  });

  it("drops a null route from an overlay while keeping the other routes", () => {
    const notify = configOf(
      render({
        notify: {
          channels: [{ name: "stand-log", adapter: "log" }],
          routes: { "*": null, "drift.detected": "stand-log" },
        },
      }),
    ).notify;
    expect(notify.routes).toEqual({ "drift.detected": "stand-log" });
  });

  it("render in the config next to the email section", () => {
    const rendered = render({
      ...EMAIL_ON,
      notify: {
        ...(EMAIL_ON.notify as Values),
        channels: [
          { name: "team-chat", adapter: "pachka", webhookUrlEnv: "DOPUSK_NOTIFY_WEBHOOK_URL" },
          { name: "stand-log", adapter: "log" },
        ],
        routes: { "*": "team-chat", "drift.detected": "stand-log" },
      },
    });
    const { notify } = configOf(rendered);
    expect(notify.channels.map((c) => c.name)).toEqual(["team-chat", "stand-log"]);
    expect(notify.routes).toEqual({ "*": "team-chat", "drift.detected": "stand-log" });
    expect(notify.email?.enabled).toBe(true);
  });
});

describe("chart: secrets.create", () => {
  const created = {
    create: true,
    migrate: { stringData: { DOPUSK_DATABASE_URL: "x" } },
    api: {
      stringData: {
        DOPUSK_DATABASE_URL: "x",
        DOPUSK_AUTH_SECRET: "x",
        DOPUSK_OIDC_CLIENT_SECRET: "x",
      },
    },
  };

  it("requires the SMTP key in the worker Secret and renders it there only", () => {
    const withoutKey = helm({
      ...EMAIL_ON,
      secrets: {
        ...created,
        worker: { smtp: { enabled: true }, stringData: { DOPUSK_DATABASE_URL: "x" } },
      },
    });
    expect(withoutKey.code).not.toBe(0);
    expect(withoutKey.stderr).toContain(SMTP_ENV);

    const rendered = render({
      ...EMAIL_ON,
      secrets: {
        ...created,
        worker: {
          smtp: { enabled: true },
          stringData: { DOPUSK_DATABASE_URL: "x", [SMTP_ENV]: "relay-password" },
        },
      },
    });
    expect(find(rendered, "Secret", "dopusk-worker-secrets").stringData?.[SMTP_ENV]).toBe(
      "relay-password",
    );
    expect(find(rendered, "Secret", "dopusk-api-secrets").stringData?.[SMTP_ENV]).toBeUndefined();
  });

  it("drops a stored SMTP password once email is switched off", () => {
    for (const [key, smtp] of [
      [SMTP_ENV, { enabled: true }],
      ["relay-password", { enabled: true, key: "relay-password" }],
    ] as const) {
      const rendered = render({
        notify: { email: { enabled: false } },
        secrets: {
          ...created,
          worker: { smtp, stringData: { DOPUSK_DATABASE_URL: "x", [key]: "stored-password" } },
        },
      });
      expect(rendered.text).not.toContain("stored-password");
      expect(rendered.text.toLowerCase()).not.toContain("smtp");
      expect(find(rendered, "Secret", "dopusk-worker-secrets").stringData?.[key]).toBeUndefined();
    }
  });

  it("does not require the key when the password lives in another Secret", () => {
    const res = helm({
      ...EMAIL_ON,
      secrets: {
        ...created,
        worker: {
          smtp: { enabled: true, existingSecret: "mail-secrets" },
          stringData: { DOPUSK_DATABASE_URL: "x" },
        },
      },
    });
    expect(res.code).toBe(0);
  });

  it("requires the user key only in the Secret that supplies it", () => {
    const withoutKey = helm({
      ...EMAIL_USER_ENV,
      secrets: {
        ...created,
        worker: {
          smtp: { enabled: true },
          stringData: { DOPUSK_DATABASE_URL: "x", [SMTP_ENV]: "relay-password" },
        },
      },
    });
    expect(withoutKey.code).not.toBe(0);
    expect(withoutKey.stderr).toContain(`must carry a value for the key ${SMTP_USER_ENV}`);

    const external = helm({
      ...EMAIL_USER_ENV,
      secrets: {
        ...created,
        worker: {
          smtp: { enabled: true, existingSecret: "mail-secrets" },
          stringData: { DOPUSK_DATABASE_URL: "x" },
        },
      },
    });
    expect(external.code).toBe(0);
  });

  it("drops the stored SMTP user when email is disabled", () => {
    const rendered = render({
      notify: { email: { enabled: false, smtp: { userEnv: SMTP_USER_ENV } } },
      secrets: {
        ...created,
        worker: { stringData: { DOPUSK_DATABASE_URL: "x", [SMTP_USER_ENV]: "relay-account" } },
      },
    });
    expect(rendered.text).not.toContain("relay-account");
    expect(rendered.text.toLowerCase()).not.toContain("smtp");
  });
});

describe("chart: values schema", () => {
  it("rejects an enabled email without sender or relay host", () => {
    expect(helm({ notify: { email: { enabled: true } } }).code).not.toBe(0);
    expect(
      helm({ notify: { email: { enabled: true, from: "noreply@example.com" } } }).code,
    ).not.toBe(0);
    expect(
      helm({
        notify: { email: { enabled: true, from: "noreply@example.com", smtp: { host: "" } } },
      }).code,
    ).not.toBe(0);
  });

  it("rejects an unknown security mode, a bad port and a stray key", () => {
    const email = (smtp: Values): Values => ({
      notify: {
        email: { enabled: true, from: "noreply@example.com", smtp: { host: "h", ...smtp } },
      },
    });
    expect(helm(email({ security: "ssl" })).code).not.toBe(0);
    expect(helm(email({ port: 70000 })).code).not.toBe(0);
    expect(helm(email({ password: "plain" })).code).not.toBe(0);
  });

  it("rejects both SMTP user sources together", () => {
    const res = helm({
      notify: {
        email: {
          enabled: true,
          from: "noreply@example.com",
          smtp: { host: "smtp.example.com", user: "mailer", userEnv: SMTP_USER_ENV },
        },
      },
    });
    expect(res.code).not.toBe(0);
    expect(res.stderr).toMatch(/notify[./]email[./]smtp.*\bnot\b.*(?:failed|validat)/i);
  });
});
