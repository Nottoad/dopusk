import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseClockOffsetMs } from "../packages/config/src/clock";
import type {
  AdminEntitlementDetail,
  ApprovalsListResponse,
  CatalogListResponse,
  CreateEntitlementBody,
  GrantsMineResponse,
  MeResponse,
  PeopleListResponse,
  PersonCard,
  RequestDetail,
  RequestsListResponse,
} from "../packages/contract/src";

const REPO_ROOT = resolve(import.meta.dir, "..");
const COMPOSE_FILE = resolve(REPO_ROOT, "deploy/compose/docker-compose.dev.yml");
const STAND_CONFIG_FILE = resolve(REPO_ROOT, "deploy/compose/config.stand.yaml");
const DEFAULT_IMAGE_TAG = "dopusk:stand";
const DEFAULT_PROJECT_NAME = "dopusk-stand";
const STAND_REALM = "dopusk-test";
const STAND_KC_ADMIN_USER = "admin";
const STAND_KC_ADMIN_PASS = "test-bootstrap-admin-password";
const STAND_SIGNIN_CLIENT_ID = "dopusk-web";
const STAND_SIGNIN_CLIENT_SECRET = "test-dopusk-web-secret";
const STAND_SERVICE_CLIENT_ID = "dopusk-connector";
const STAND_SERVICE_CLIENT_SECRET = "test-dopusk-connector-secret";
const STAND_TEST_USER = "alice";
const STAND_TEST_USER_EMAIL = "alice@example.com";
const STAND_TEST_DOMAIN = "example.com";
const STAND_TEST_USER_PASS = "test-user-password";
const STAND_ADMIN_USER = "dopusk-admin";
const STAND_SIGNIN_PROVIDER = "keycloak";
const STAND_SIGNIN_CALLBACK_PATH = `/api/auth/callback/${STAND_SIGNIN_PROVIDER}`;
const STAND_DEFAULT_API_PORT = "3000";
const STAND_BROWSER_HOSTS = ["localhost", "127.0.0.1"] as const;

// Fictional catalog seeded through the API: groups and roles of the realm fixture.
const STAND_SEED_SYSTEM = "keycloak";
const STAND_SEED_SYSTEM_OWNERS = ["alice"];
const STAND_SEED_ENTITLEMENTS: readonly (Omit<
  CreateEntitlementBody,
  "system" | "isRequestable" | "reconcileMode" | "termPolicy"
> & { termPolicy?: CreateEntitlementBody["termPolicy"] })[] = [
  {
    code: "dev-team",
    name: "Dev Team",
    description: "Developers with read-only access to sample applications",
    details:
      "Use this access to investigate a deployment or check a service before handing an incident over.\n\n- View deployments and service dashboards.\n- Read application logs.\n\nRequest **Dev Team Backend** if you need to change a service.",
    externalRef: { object: "/dev-team", realmRoles: ["app-viewer"] },
    approvalClass: "standard",
  },
  {
    code: "dev-team-backend",
    name: "Dev Team Backend",
    description: "Backend developers with editor access to sample applications",
    details:
      "Use this access to maintain the sample application's backend.\n\n- Edit service configuration in the test environment.\n- Restart a failed test deployment.\n\nProduction changes require a separate request.",
    externalRef: { object: "/dev-team/backend", realmRoles: ["app-editor"] },
    approvalClass: "privileged",
  },
  {
    code: "ops-team",
    name: "Ops Team",
    description: "Operations with read-only access to sample applications",
    externalRef: { object: "/ops-team", realmRoles: ["app-viewer"] },
    approvalClass: "standard",
  },
  {
    code: "qa-team",
    name: "QA Team",
    description: "Quality engineers with the sample application reader role",
    details:
      "Use this access to verify a release in the test environment.\n\n- Read the release checklist and test results.\n- Inspect failed cases without changing the environment.",
    externalRef: { object: "/qa-team", clientRoles: { "sample-app": ["sample-reader"] } },
    approvalClass: "standard",
  },
  {
    code: "release-viewer",
    name: "Release viewer",
    description: "Read the release calendar, progress and deployment results",
    externalRef: { object: "/release-viewer", realmRoles: ["app-viewer"] },
    approvalClass: "standard",
  },
  {
    code: "release-editor",
    name: "Release editor",
    description: "Update release checklists and test deployments",
    externalRef: { object: "/release-editor", realmRoles: ["app-editor"] },
    approvalClass: "standard",
    termPolicy: "fixed",
    defaultTermDays: 7,
    maxTermDays: 30,
  },
  {
    code: "support-viewer",
    name: "Support viewer",
    description: "View support tickets and service status",
    externalRef: { object: "/support-viewer", realmRoles: ["app-viewer"] },
    approvalClass: "standard",
  },
  {
    code: "support-operator",
    name: "Support operator",
    description: "Triage tickets and coordinate support handoffs",
    externalRef: { object: "/support-operator", realmRoles: ["app-editor"] },
    approvalClass: "standard",
  },
];
const STAND_SEED_ENTITLEMENT_OWNERS: Readonly<Record<string, readonly string[]>> = {
  "dev-team-backend": ["bob"],
};
const STAND_SEED_PROFILES = {
  "dopusk-admin": { team: "IT Operations", title: "Access Administrator" },
  alice: { team: "Platform Engineering", title: "Platform Engineer" },
  bob: { team: "Customer Support", title: "Support Lead" },
  carol: { team: "Quality Engineering", title: "Test Engineer" },
} as const;
const STAND_BOB_ACCESS = ["release-viewer", "support-viewer"] as const;
const STAND_EXPIRING_ACCESS = "release-editor";
const STAND_OFFBOARDING_LOGIN = "dana";

interface StandContext {
  imageTag: string;
  projectName: string;
  apiPort: string;
  kcPort: string;
  mailpitPort: string;
  codespace?: { name: string; domain: string };
}

// GitHub Codespaces opens a forwarded port at its own HTTPS address, not on the browser's localhost.
export function browserUrl(ctx: StandContext, port: string): string {
  return ctx.codespace
    ? `https://${ctx.codespace.name}-${port}.${ctx.codespace.domain}`
    : `http://localhost:${port}`;
}

// Forwarded addresses sit behind GitHub sign-in; the stand scripts reach the same ports on loopback.
function onLoopback(ctx: StandContext, url: string): string {
  const parsed = new URL(url);
  const port = [ctx.apiPort, ctx.kcPort].find(
    (candidate) => new URL(browserUrl(ctx, candidate)).origin === parsed.origin,
  );
  return port === undefined ? url : `http://localhost:${port}${parsed.pathname}${parsed.search}`;
}

// The stand owns the loopback entries of the sign-in client and, inside Codespaces, those on the
// forwarding domain: each run replaces them with the realm fixture's http://localhost:3000, the
// current panel port and the forwarded address, so entries of an earlier port do not pile up.
// The forwarded address leaves the machine, so it may redirect to the sign-in callback only.
export function withStandBrowserOrigins(
  client: { redirectUris?: readonly string[]; webOrigins?: readonly string[] },
  ctx: StandContext,
): { redirectUris: string[]; webOrigins: string[] } {
  const loopback = [...new Set([STAND_DEFAULT_API_PORT, ctx.apiPort])].flatMap((port) =>
    STAND_BROWSER_HOSTS.map((host) => `http://${host}:${port}`),
  );
  const redirectUris = loopback.map((origin) => `${origin}/*`);
  const origins = [...loopback];
  const domain = ctx.codespace?.domain;
  if (ctx.codespace) {
    const forwarded = browserUrl(ctx, ctx.apiPort);
    redirectUris.push(`${forwarded}${STAND_SIGNIN_CALLBACK_PATH}`);
    origins.push(forwarded);
  }
  const ownedByStand = (value: string) => {
    if (!URL.canParse(value)) {
      return false;
    }
    const { hostname } = new URL(value);
    return (
      STAND_BROWSER_HOSTS.some((host) => host === hostname) ||
      (domain !== undefined && hostname.endsWith(`.${domain}`))
    );
  };
  const unrelated = (values: readonly string[] = []) =>
    values.filter((value) => !ownedByStand(value));
  const unique = (values: readonly string[]) => [...new Set(values)];
  return {
    redirectUris: unique([...unrelated(client.redirectUris), ...redirectUris]),
    webOrigins: unique([...unrelated(client.webOrigins), ...origins]),
  };
}

export function getContext(): StandContext {
  const codespaceName = process.env.CODESPACE_NAME;
  const forwardingDomain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  return {
    imageTag: process.env.DOPUSK_STAND_IMAGE ?? DEFAULT_IMAGE_TAG,
    projectName:
      process.env.DOPUSK_STAND_PROJECT ?? process.env.COMPOSE_PROJECT_NAME ?? DEFAULT_PROJECT_NAME,
    apiPort: process.env.DOPUSK_STAND_API_PORT ?? STAND_DEFAULT_API_PORT,
    kcPort: process.env.DOPUSK_STAND_KC_PORT ?? "8080",
    mailpitPort: process.env.DOPUSK_STAND_MAILPIT_PORT ?? "8025",
    ...(codespaceName && forwardingDomain
      ? { codespace: { name: codespaceName, domain: forwardingDomain } }
      : {}),
  };
}

function runCommand(
  cmd: string[],
  options: { cwd?: string; env?: Record<string, string | undefined>; capture?: boolean } = {},
): { exitCode: number; stdout: string; stderr: string } {
  const proc = Bun.spawnSync(cmd, {
    cwd: options.cwd ?? REPO_ROOT,
    env: options.env ?? process.env,
    stdin: "inherit",
    stdout: options.capture ? "pipe" : "inherit",
    stderr: options.capture ? "pipe" : "inherit",
  });

  const stdout = options.capture && proc.stdout ? proc.stdout.toString("utf8") : "";
  const stderr = options.capture && proc.stderr ? proc.stderr.toString("utf8") : "";
  if (proc.exitCode !== 0) {
    const detail = options.capture && stderr ? `\n${stderr}` : "";
    throw new Error(`Command failed (${proc.exitCode}): ${cmd.join(" ")}${detail}`);
  }
  return { exitCode: proc.exitCode, stdout, stderr };
}

function composeBaseArgs(ctx: StandContext): string[] {
  return ["docker", "compose", "-f", COMPOSE_FILE, "-p", ctx.projectName];
}

function getApiContainerId(ctx: StandContext): string {
  const { stdout } = runCommand(
    ["docker", "compose", "-f", COMPOSE_FILE, "-p", ctx.projectName, "ps", "-q", "api"],
    { capture: true },
  );
  const id = stdout.trim();
  if (!id) {
    throw new Error("Stand api container is not running");
  }
  return id;
}

function resolveClockVolumeName(ctx: StandContext): string {
  const psRes = Bun.spawnSync(
    ["docker", "compose", "-f", COMPOSE_FILE, "-p", ctx.projectName, "ps", "-q", "api"],
    { cwd: REPO_ROOT, stdout: "pipe", stderr: "pipe" },
  );
  const apiId = psRes.exitCode === 0 ? psRes.stdout.toString("utf8").trim() : "";
  if (apiId) {
    const inspectRes = runCommand(
      [
        "docker",
        "inspect",
        apiId,
        "--format",
        '{{range .Mounts}}{{if eq .Destination "/var/lib/dopusk/clock"}}{{.Name}}{{end}}{{end}}',
      ],
      { capture: true },
    );
    const mountName = inspectRes.stdout.trim();
    if (mountName) {
      return mountName;
    }
  }
  const normalizedProject = ctx.projectName.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return `${normalizedProject}_clock_data`;
}

async function waitForReadyz(ctx: StandContext, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const url = `http://127.0.0.1:${ctx.apiPort}/readyz`;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status === 200) {
        const body = (await res.json()) as { status?: string };
        if (body.status === "ready") {
          return;
        }
      }
    } catch {
      // Retry until ready or timeout.
    }
    await Bun.sleep(1000);
  }
  throw new Error(`Timed out waiting for ${url} to respond 200`);
}

function setupKeycloakPermissions(ctx: StandContext, run: typeof runCommand): void {
  const kcUrl = `http://127.0.0.1:${ctx.kcPort}`;
  const inlineScript = [
    'import { KeycloakAdminClient, requestPasswordToken } from "./apps/cli/src/keycloak-setup/keycloak-http.ts";',
    'import { setupKeycloakPermissions } from "./apps/cli/src/keycloak-setup/setup-permissions.ts";',
    'import { ensureProbeFixture } from "./scripts/keycloak-setup/probe-fixture.ts";',
    "const baseUrl = process.env.STAND_KC_URL;",
    "if (!baseUrl) throw new Error('STAND_KC_URL is required');",
    `const adminApi = new KeycloakAdminClient(baseUrl, "${STAND_REALM}", () =>`,
    "  requestPasswordToken({",
    "    baseUrl,",
    '    realm: "master",',
    '    clientId: "admin-cli",',
    `    username: "${STAND_KC_ADMIN_USER}",`,
    `    password: "${STAND_KC_ADMIN_PASS}",`,
    "  }),",
    ");",
    "await ensureProbeFixture(adminApi);",
    "await setupKeycloakPermissions(adminApi, {",
    `  serviceClientId: "${STAND_SERVICE_CLIENT_ID}",`,
    '  protectedUsernames: ["dopusk-admin", "break-glass"],',
    '  forbiddenRealmRoleNames: ["realm-admin-custom"],',
    '  smtp: { host: "mailpit", port: 1025, from: "noreply@example.com", fromDisplayName: "dopusk" },',
    "});",
  ].join("\n");

  run([process.execPath, "-e", inlineScript], {
    env: {
      ...process.env,
      STAND_KC_URL: kcUrl,
    },
  });
}

async function allowStandBrowserOrigins(ctx: StandContext): Promise<void> {
  const kcBase = `http://127.0.0.1:${ctx.kcPort}`;
  const tokenRes = await fetch(`${kcBase}/realms/master/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "password",
      client_id: "admin-cli",
      username: STAND_KC_ADMIN_USER,
      password: STAND_KC_ADMIN_PASS,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Keycloak admin token request failed: HTTP ${tokenRes.status}`);
  }
  const { access_token: adminToken } = (await tokenRes.json()) as { access_token: string };
  const headers = { authorization: `Bearer ${adminToken}`, "content-type": "application/json" };
  const clientsUrl = `${kcBase}/admin/realms/${STAND_REALM}/clients`;

  const lookupRes = await fetch(`${clientsUrl}?clientId=${STAND_SIGNIN_CLIENT_ID}`, { headers });
  if (!lookupRes.ok) {
    throw new Error(`Failed to look up ${STAND_SIGNIN_CLIENT_ID}: HTTP ${lookupRes.status}`);
  }
  const [client] = (await lookupRes.json()) as Array<{
    id: string;
    redirectUris?: string[];
    webOrigins?: string[];
  }>;
  if (!client) {
    throw new Error(`Keycloak client ${STAND_SIGNIN_CLIENT_ID} not found`);
  }
  const updateRes = await fetch(`${clientsUrl}/${client.id}`, {
    method: "PUT",
    headers,
    body: JSON.stringify(withStandBrowserOrigins(client, ctx)),
  });
  if (!updateRes.ok) {
    throw new Error(
      `Failed to allow ${browserUrl(ctx, ctx.apiPort)} for ${STAND_SIGNIN_CLIENT_ID}: HTTP ${updateRes.status}`,
    );
  }
}

// `run` is a parameter so tests can observe what the launch executes without Docker.
export async function standUp(
  ctx: StandContext,
  run: typeof runCommand = runCommand,
): Promise<void> {
  if (process.env.DOPUSK_STAND_SKIP_BUILD !== "1") {
    run(["docker", "build", "-t", ctx.imageTag, "-f", "Dockerfile", "."]);
  }

  run([...composeBaseArgs(ctx), "--profile", "app", "up", "-d", "--wait"], {
    env: {
      ...process.env,
      DOPUSK_STAND_APP_URL: browserUrl(ctx, ctx.apiPort),
      DOPUSK_STAND_KC_URL: browserUrl(ctx, ctx.kcPort),
    },
  });

  setupKeycloakPermissions(ctx, run);
  await allowStandBrowserOrigins(ctx);
  await waitForReadyz(ctx);

  console.log(standSummary(ctx));
}

// The roles hold after `stand:seed`; before it only the first administrator can sign in.
const STAND_ACCOUNT_NOTES: ReadonlyArray<readonly [login: string, note: string]> = [
  [STAND_ADMIN_USER, "administrator"],
  [STAND_TEST_USER, "owner of the seeded system, approves requests"],
  ["bob", "owner of Dev Team Backend"],
  ["carol", "regular member, requests access"],
  ["break-glass", "protected account"],
];

export function standSummary(ctx: StandContext): string {
  const accountWidth = Math.max(...STAND_ACCOUNT_NOTES.map(([login]) => login.length));
  return [
    "Stand is ready:",
    `  dopusk panel:  ${browserUrl(ctx, ctx.apiPort)}`,
    `  Keycloak:      ${browserUrl(ctx, ctx.kcPort)}/realms/${STAND_REALM}`,
    `  Mailpit:       ${browserUrl(ctx, ctx.mailpitPort)}`,
    "",
    `Test accounts, the password of each is ${STAND_TEST_USER_PASS}:`,
    ...STAND_ACCOUNT_NOTES.map(([login, note]) => `  ${login.padEnd(accountWidth)}  ${note}`),
    "",
    "Next step: bun run stand:seed",
    `  (sample catalog and owners, sign-up for @${STAND_TEST_DOMAIN}; alice, bob and carol cannot sign in before it)`,
  ].join("\n");
}

function standDown(ctx: StandContext): void {
  runCommand([...composeBaseArgs(ctx), "--profile", "app", "down", "--remove-orphans"]);
}

async function standReset(ctx: StandContext): Promise<void> {
  runCommand([...composeBaseArgs(ctx), "--profile", "app", "down", "-v", "--remove-orphans"]);
  await standUp(ctx);
}

function standClock(ctx: StandContext, offsetArg: string | undefined): void {
  if (!offsetArg) {
    throw new Error("Usage: bun run stand:clock <offset|reset> (e.g. +1d, +30d, reset)");
  }

  const volumeName = resolveClockVolumeName(ctx);

  if (offsetArg === "reset") {
    runCommand([
      "docker",
      "run",
      "--rm",
      "--user",
      "0",
      "--entrypoint",
      "sh",
      "-v",
      `${volumeName}:/var/lib/dopusk/clock`,
      ctx.imageTag,
      "-c",
      "rm -f /var/lib/dopusk/clock/offset",
    ]);
    console.log("Stand clock reset to system time (offset file removed).");
    return;
  }

  const offsetMs = parseClockOffsetMs(offsetArg);
  runCommand([
    "docker",
    "run",
    "--rm",
    "--user",
    "0",
    "--entrypoint",
    "sh",
    "-v",
    `${volumeName}:/var/lib/dopusk/clock`,
    "-e",
    `DOPUSK_CLOCK_VALUE=${offsetArg.trim()}`,
    ctx.imageTag,
    "-c",
    'printf "%s\\n" "$DOPUSK_CLOCK_VALUE" > /var/lib/dopusk/clock/offset && chmod 0644 /var/lib/dopusk/clock/offset',
  ]);
  console.log(`Stand clock offset set to ${offsetArg.trim()} (${offsetMs} ms).`);
}

interface StandConfigShape {
  systems?: Array<{
    secrets?: Record<string, unknown>;
  }>;
}

function assertNoConnectorSecretsInApi(ctx: StandContext): void {
  const parsed = Bun.YAML.parse(readFileSync(STAND_CONFIG_FILE, "utf8")) as StandConfigShape | null;

  const forbiddenEnvVars = new Set<string>(["GITLAB_ADMIN_TOKEN"]);
  for (const system of parsed?.systems ?? []) {
    for (const envName of Object.values(system.secrets ?? {})) {
      if (typeof envName === "string" && envName.trim() !== "") {
        forbiddenEnvVars.add(envName);
      }
    }
  }

  const apiId = getApiContainerId(ctx);
  const inspectRes = runCommand(["docker", "inspect", apiId, "--format", "{{json .Config.Env}}"], {
    capture: true,
  });
  const envEntries = JSON.parse(inspectRes.stdout.trim()) as string[];
  const presentKeys = new Set(
    envEntries
      .map((entry) => {
        const eqIdx = entry.indexOf("=");
        return eqIdx === -1 ? entry : entry.slice(0, eqIdx);
      })
      .filter((key) => key.length > 0),
  );

  const leaked = [...forbiddenEnvVars].filter((name) => presentKeys.has(name));
  if (leaked.length > 0) {
    throw new Error(`Connector secret env vars found in api container: ${leaked.join(", ")}`);
  }

  const logsRes = runCommand(["docker", "logs", apiId], { capture: true });
  if (
    logsRes.stdout.includes("connector secret env var") ||
    logsRes.stderr.includes("connector secret env var")
  ) {
    throw new Error("api container logged a connector secret warning");
  }
  console.log(`PASS api-no-connector-secrets (checked ${[...forbiddenEnvVars].join(", ")})`);
}

function extractCookieHeader(headers: Headers): string {
  const setCookies = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  const pairs: string[] = [];
  for (const raw of setCookies) {
    const first = raw.split(";")[0]?.trim();
    if (first) {
      pairs.push(first);
    }
  }
  return pairs.join("; ");
}

function mergeCookieHeader(existing: string, nextHeaders: Headers): string {
  const cookieMap = new Map<string, string>();
  for (const source of [existing, extractCookieHeader(nextHeaders)]) {
    for (const part of source.split(";")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      cookieMap.set(trimmed.slice(0, eq), trimmed.slice(eq + 1));
    }
  }
  return [...cookieMap.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function decodeHtmlEntities(value: string): string {
  return value.replaceAll("&amp;", "&");
}

async function verifyKeycloakOidcLogin(ctx: StandContext): Promise<void> {
  const kcRealmBase = `http://127.0.0.1:${ctx.kcPort}/realms/${STAND_REALM}/protocol/openid-connect`;
  const redirectUri = `http://localhost:${ctx.apiPort}/api/auth/callback/keycloak`;
  const authUrl = new URL(`${kcRealmBase}/auth`);
  authUrl.searchParams.set("client_id", STAND_SIGNIN_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", "stand-verify-state");

  const authPageRes = await fetch(authUrl, { redirect: "manual" });
  if (authPageRes.status !== 200) {
    throw new Error(`Expected Keycloak login page HTTP 200, got ${authPageRes.status}`);
  }
  const cookies = mergeCookieHeader("", authPageRes.headers);
  const html = await authPageRes.text();
  const actionMatch = /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(html);
  if (!actionMatch?.[1]) {
    throw new Error("Could not find Keycloak login form action URL");
  }
  const actionUrl = onLoopback(ctx, decodeHtmlEntities(actionMatch[1]));

  const loginRes = await fetch(actionUrl, {
    method: "POST",
    redirect: "manual",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      cookie: cookies,
    },
    body: new URLSearchParams({
      username: STAND_TEST_USER,
      password: STAND_TEST_USER_PASS,
      credentialId: "",
    }),
  });
  if (loginRes.status !== 302) {
    throw new Error(`Expected Keycloak login redirect 302, got ${loginRes.status}`);
  }
  const location = loginRes.headers.get("location");
  if (!location) {
    throw new Error("Missing Location header after Keycloak login");
  }
  const callbackUrl = new URL(location);
  const code = callbackUrl.searchParams.get("code");
  if (!code) {
    throw new Error(`Missing authorization code in redirect: ${location}`);
  }

  const tokenRes = await fetch(`${kcRealmBase}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: STAND_SIGNIN_CLIENT_ID,
      client_secret: STAND_SIGNIN_CLIENT_SECRET,
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Keycloak token exchange failed with HTTP ${tokenRes.status}`);
  }
  const tokens = (await tokenRes.json()) as { access_token?: string; id_token?: string };
  if (!tokens.access_token || !tokens.id_token) {
    throw new Error("Keycloak token response missing access_token or id_token");
  }
  console.log(`PASS keycloak-oidc-login (user=${STAND_TEST_USER})`);
}

async function verifyKeycloakSetPasswordEmail(ctx: StandContext): Promise<void> {
  const kcBase = `http://127.0.0.1:${ctx.kcPort}`;
  const mailpitApi = `http://127.0.0.1:${ctx.mailpitPort}/api/v1`;

  await fetch(`${mailpitApi}/messages`, { method: "DELETE" });

  const tokenRes = await fetch(`${kcBase}/realms/${STAND_REALM}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: STAND_SERVICE_CLIENT_ID,
      client_secret: STAND_SERVICE_CLIENT_SECRET,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Service client token request failed: HTTP ${tokenRes.status}`);
  }
  const { access_token: serviceToken } = (await tokenRes.json()) as { access_token: string };

  const usersRes = await fetch(
    `${kcBase}/admin/realms/${STAND_REALM}/users?username=${encodeURIComponent(STAND_TEST_USER)}&exact=true`,
    { headers: { authorization: `Bearer ${serviceToken}` } },
  );
  if (!usersRes.ok) {
    throw new Error(`Failed to look up test user in Keycloak: HTTP ${usersRes.status}`);
  }
  const users = (await usersRes.json()) as Array<{ id: string; username: string }>;
  const targetUser = users[0];
  if (!targetUser) {
    throw new Error(`User ${STAND_TEST_USER} not found in Keycloak`);
  }

  const emailActionRes = await fetch(
    `${kcBase}/admin/realms/${STAND_REALM}/users/${targetUser.id}/execute-actions-email`,
    {
      method: "PUT",
      headers: {
        authorization: `Bearer ${serviceToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(["UPDATE_PASSWORD"]),
    },
  );
  if (!emailActionRes.ok) {
    const errText = await emailActionRes.text();
    throw new Error(`execute-actions-email failed: HTTP ${emailActionRes.status} ${errText}`);
  }

  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const mailRes = await fetch(`${mailpitApi}/messages`);
    if (mailRes.ok) {
      const data = (await mailRes.json()) as {
        messages?: Array<{ Subject?: string; To?: Array<{ Address?: string }> }>;
      };
      const found = (data.messages ?? []).find((m) =>
        (m.To ?? []).some((recipient) => recipient.Address === STAND_TEST_USER_EMAIL),
      );
      if (found) {
        console.log(
          `PASS mailpit-set-password-email (to=${STAND_TEST_USER_EMAIL}, subject="${found.Subject ?? ""}")`,
        );
        return;
      }
    }
    await Bun.sleep(500);
  }
  throw new Error(
    `Timed out waiting for set-password email to ${STAND_TEST_USER_EMAIL} in Mailpit`,
  );
}

function readContainerClockOffsetMs(apiContainerId: string): number {
  const probeScript = [
    'import { createClock, loadConfig } from "/app/packages/config/src/index.ts";',
    'const config = loadConfig(process.env, { profile: "api" });',
    "const clock = createClock(config);",
    "const offsetMs = clock.now().getTime() - Date.now();",
    "console.log(JSON.stringify({ offsetMs, iso: clock.now().toISOString() }));",
  ].join(" ");

  const res = runCommand(["docker", "exec", apiContainerId, "bun", "-e", probeScript], {
    capture: true,
  });
  const parsed = JSON.parse(res.stdout.trim()) as { offsetMs: number; iso: string };
  return parsed.offsetMs;
}

function getContainerStartSnapshot(apiContainerId: string): {
  startedAt: string;
  restartCount: number;
} {
  const res = runCommand(
    ["docker", "inspect", apiContainerId, "--format", "{{.State.StartedAt}}|{{.RestartCount}}"],
    { capture: true },
  );
  const [startedAt = "", restartRaw = "0"] = res.stdout.trim().split("|");
  return { startedAt, restartCount: Number(restartRaw) };
}

async function verifyClockShift(ctx: StandContext): Promise<void> {
  const apiId = getApiContainerId(ctx);
  const before = getContainerStartSnapshot(apiId);

  standClock(ctx, "+1d");
  await Bun.sleep(1100);
  const shiftedMs = readContainerClockOffsetMs(apiId);
  const oneDayMs = 86_400_000;
  if (Math.abs(shiftedMs - oneDayMs) > 10_000) {
    throw new Error(`Expected +1d clock offset (~${oneDayMs}ms), got ${shiftedMs}ms`);
  }

  standClock(ctx, "reset");
  await Bun.sleep(1100);
  const resetMs = readContainerClockOffsetMs(apiId);
  if (Math.abs(resetMs) > 10_000) {
    throw new Error(`Expected reset clock offset (~0ms), got ${resetMs}ms`);
  }

  const after = getContainerStartSnapshot(apiId);
  if (after.startedAt !== before.startedAt || after.restartCount !== before.restartCount) {
    throw new Error("api container restarted during clock shift");
  }

  console.log(
    `PASS stand-clock (shiftedMs=${shiftedMs}, resetMs=${resetMs}, apiRestartCount=${after.restartCount})`,
  );
}

async function standVerify(ctx: StandContext): Promise<void> {
  const healthRes = await fetch(`http://127.0.0.1:${ctx.apiPort}/healthz`);
  if (healthRes.status !== 200) {
    throw new Error(`/healthz returned ${healthRes.status}`);
  }
  const readyRes = await fetch(`http://127.0.0.1:${ctx.apiPort}/readyz`);
  if (readyRes.status !== 200) {
    throw new Error(`/readyz returned ${readyRes.status}`);
  }
  console.log("PASS api-probes (/healthz 200, /readyz 200)");

  assertNoConnectorSecretsInApi(ctx);

  const checkPermsScript = [
    'import { checkKeycloakPerms } from "./scripts/verify-connectors/kc-check-perms.ts";',
    "const baseUrl = process.env.STAND_KC_URL;",
    "if (!baseUrl) throw new Error('STAND_KC_URL is required');",
    "const result = await checkKeycloakPerms({",
    "  baseUrl,",
    `  realm: "${STAND_REALM}",`,
    `  clientId: "${STAND_SERVICE_CLIENT_ID}",`,
    `  clientSecret: "${STAND_SERVICE_CLIENT_SECRET}",`,
    '  protectedUsernames: ["dopusk-verify-protected"],',
    '  unprotectedUsername: "dopusk-verify-unprotected",',
    '  testGroupName: "dev-team",',
    '  privilegedGroupName: "dopusk-verify-privileged",',
    '  forbiddenRealmRoleNames: ["realm-admin-custom"],',
    '  forbiddenCompositeRoleNames: ["composite-forbidden", "composite-forbidden-nested"],',
    '  benignCompositeRoleNames: ["composite-benign"],',
    "  probeUnprotectedResetPassword: false,",
    "});",
    "for (const probe of result.probes) {",
    '  const tag = probe.passed ? "PASS" : "FAIL";',
    '  console.log(tag + " " + probe.name + " expected=" + probe.expectedStatus + " actual=" + probe.actualStatus);',
    "}",
    "if (!result.passed) process.exit(1);",
  ].join("\n");

  runCommand([process.execPath, "-e", checkPermsScript], {
    env: {
      ...process.env,
      STAND_KC_URL: `http://127.0.0.1:${ctx.kcPort}`,
    },
  });

  await verifyKeycloakOidcLogin(ctx);
  await verifyKeycloakSetPasswordEmail(ctx);
  await verifyDopuskEmail(ctx);
  await verifyClockShift(ctx);
}

interface SeedPersonRef {
  id: number;
  login: string;
  inherited?: boolean;
}

interface SeedCatalogItem {
  id: number;
  code: string;
  system: { code: string };
  owners: SeedPersonRef[];
}

// Signs in through the panel's own OIDC flow and returns the session cookie header.
async function signInToStand(ctx: StandContext, username: string): Promise<string> {
  const apiBase = `http://localhost:${ctx.apiPort}`;
  // better-auth allows three sign-ins per window; wait it out a few times at most.
  let start: Response = new Response(null);
  for (let attempt = 0; attempt <= 3; attempt += 1) {
    start = await fetch(`${apiBase}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: STAND_SIGNIN_PROVIDER }),
    });
    if (start.status !== 429) {
      break;
    }
    await Bun.sleep(Number(start.headers.get("x-retry-after") ?? 10) * 1000);
  }
  const started = (await start.json().catch(() => null)) as { url?: string } | null;
  const authorizeUrl = started?.url;
  if (!start.ok || !authorizeUrl) {
    throw new Error(`Sign-in did not start (HTTP ${start.status})`);
  }
  const apiCookies = extractCookieHeader(start.headers);

  const authPageRes = await fetch(onLoopback(ctx, authorizeUrl), { redirect: "manual" });
  if (authPageRes.status !== 200) {
    throw new Error(`Expected Keycloak login page HTTP 200, got ${authPageRes.status}`);
  }
  const keycloakCookies = extractCookieHeader(authPageRes.headers);
  const html = await authPageRes.text();
  const actionMatch = /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(html);
  if (!actionMatch?.[1]) {
    throw new Error("Could not find Keycloak login form action URL");
  }
  const loginRes = await fetch(onLoopback(ctx, decodeHtmlEntities(actionMatch[1])), {
    method: "POST",
    redirect: "manual",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      cookie: keycloakCookies,
    },
    body: new URLSearchParams({
      username,
      password: STAND_TEST_USER_PASS,
      credentialId: "",
    }),
  });
  if (loginRes.status !== 302) {
    throw new Error(`Expected Keycloak login redirect 302, got ${loginRes.status}`);
  }
  const callbackUrl = loginRes.headers.get("location");
  if (!callbackUrl?.startsWith(`${browserUrl(ctx, ctx.apiPort)}${STAND_SIGNIN_CALLBACK_PATH}`)) {
    throw new Error(`Unexpected callback redirect after Keycloak login: ${callbackUrl}`);
  }
  const callbackRes = await fetch(onLoopback(ctx, callbackUrl), {
    redirect: "manual",
    headers: { cookie: apiCookies },
  });
  if (
    callbackRes.status !== 302 ||
    !extractCookieHeader(callbackRes.headers).includes("session_token")
  ) {
    throw new Error(
      `Sign-in callback did not open a session for ${username} (HTTP ${callbackRes.status})`,
    );
  }
  return mergeCookieHeader(apiCookies, callbackRes.headers);
}

async function standApi(
  ctx: StandContext,
  cookie: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const res = await fetch(`http://localhost:${ctx.apiPort}${path}`, {
    method,
    headers: {
      cookie,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const parsed: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(`${method} ${path} returned HTTP ${res.status}: ${JSON.stringify(parsed)}`);
  }
  return parsed;
}

function samePeople(logins: readonly string[], people: readonly SeedPersonRef[]): boolean {
  const expected = [...logins].sort().join(",");
  const actual = people
    .map((person) => person.login)
    .sort()
    .join(",");
  return expected === actual;
}

async function waitForSeed(
  description: string,
  ready: () => Promise<boolean>,
  timeoutMs = 45_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await ready()) return;
    await Bun.sleep(500);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

async function seedBobAccess(
  ctx: StandContext,
  adminCookie: string,
  bobCookie: string,
  codes: readonly string[],
  requestedUntil?: string,
): Promise<void> {
  const catalog = (await standApi(
    ctx,
    bobCookie,
    "GET",
    "/api/catalog?limit=100",
  )) as CatalogListResponse;
  const access = codes.map((code) => {
    const item = catalog.items.find((candidate) => candidate.code === code);
    if (!item) throw new Error(`Missing access ${code} for the stand fixture`);
    return item;
  });
  const unrequested = access.filter((item) => !item.mine && item.pendingItemId === undefined);
  if (unrequested.length > 0) {
    await standApi(ctx, bobCookie, "POST", "/api/requests", {
      justification: requestedUntil
        ? "Review a test deployment during the release handoff"
        : "Review deployment status and triage support tickets during the shift",
      items: unrequested.map((item) => ({
        entitlementId: item.id,
        ...(requestedUntil ? { requestedUntil } : { perpetual: true }),
      })),
    });
  }
  const approvals = (await standApi(
    ctx,
    adminCookie,
    "GET",
    "/api/approvals?limit=100",
  )) as ApprovalsListResponse;
  for (const item of approvals.items) {
    if (item.beneficiary.login === "bob" && codes.includes(item.entitlement.code)) {
      await standApi(ctx, adminCookie, "POST", `/api/request-items/${item.itemId}/decision`, {
        decision: "approved",
      });
    }
  }
  await waitForSeed("Bob's fixture grants", async () => {
    const grants = (await standApi(
      ctx,
      bobCookie,
      "GET",
      "/api/grants/mine",
    )) as GrantsMineResponse;
    return codes.every((code) =>
      grants.items.some((item) => item.entitlement.code === code && item.status === "active"),
    );
  });
}

async function seedOffboarding(
  ctx: StandContext,
  adminCookie: string,
  ownerCookie: string,
  entitlementId: number,
): Promise<void> {
  const people = (await standApi(
    ctx,
    adminCookie,
    "GET",
    `/api/people?q=${STAND_OFFBOARDING_LOGIN}`,
  )) as PeopleListResponse;
  const existing = people.items.find((person) => person.login === STAND_OFFBOARDING_LOGIN);
  const email = `${STAND_OFFBOARDING_LOGIN}@${STAND_TEST_DOMAIN}`;
  const fullName = "Dana Example";
  if (existing && (existing.email !== email || existing.fullName !== fullName)) {
    throw new Error("The stand offboarding fixture login is already in use");
  }
  let personId: number;
  let onboarding: RequestDetail | undefined;
  if (existing) {
    personId = existing.id;
    if (existing.status === "pending") {
      const { items } = (await standApi(
        ctx,
        adminCookie,
        "GET",
        `/api/requests?scope=all&person=${personId}&kind=onboarding`,
      )) as RequestsListResponse;
      const request = items[0];
      if (!request) throw new Error("Missing onboarding request for the stand fixture");
      onboarding = (await standApi(
        ctx,
        adminCookie,
        "GET",
        `/api/requests/${request.id}`,
      )) as RequestDetail;
    }
  } else {
    onboarding = (await standApi(ctx, adminCookie, "POST", "/api/onboarding", {
      login: STAND_OFFBOARDING_LOGIN,
      fullName,
      email,
      kind: "employee",
      justification: "Support coverage for a test release",
      items: [{ entitlementId, perpetual: true }],
    })) as RequestDetail;
    personId = onboarding.beneficiary.id;
  }
  const personPath = `/api/people/${personId}`;
  if (existing?.status !== "disabled") {
    for (const item of onboarding?.items ?? []) {
      if (item.status === "pending") {
        await standApi(ctx, ownerCookie, "POST", `/api/request-items/${item.id}/decision`, {
          decision: "approved",
        });
      }
    }
    await waitForSeed(
      "Dana's provisioned access",
      async () => {
        const card = (await standApi(ctx, adminCookie, "GET", personPath)) as PersonCard;
        return card.grants.some(
          (grant) => grant.entitlement.id === entitlementId && grant.status === "active",
        );
      },
      100_000,
    );
    await standApi(ctx, adminCookie, "POST", `${personPath}/offboard`, {
      justification: "The test release support assignment ended",
    });
  }
  await waitForSeed("Dana's completed offboarding", async () => {
    const card = (await standApi(ctx, adminCookie, "GET", personPath)) as PersonCard;
    return card.offboarding?.status === "completed";
  });
}

async function seedLifecycleMetrics(
  ctx: StandContext,
  adminCookie: string,
  bobCookie: string,
): Promise<void> {
  const historyPath = "/api/grants/mine?history=true&limit=100";
  const expiryRecorded = async () => {
    const history = (await standApi(ctx, bobCookie, "GET", historyPath)) as GrantsMineResponse;
    return history.items.some(
      (item) => item.entitlement.code === STAND_EXPIRING_ACCESS && item.revokeReason === "expired",
    );
  };
  if (!(await expiryRecorded())) {
    const grants = (await standApi(
      ctx,
      bobCookie,
      "GET",
      "/api/grants/mine",
    )) as GrantsMineResponse;
    if (!grants.items.some((item) => item.entitlement.code === STAND_EXPIRING_ACCESS)) {
      const now = grants.serverTime ? new Date(grants.serverTime).getTime() : Date.now();
      await seedBobAccess(
        ctx,
        adminCookie,
        bobCookie,
        [STAND_EXPIRING_ACCESS],
        new Date(now + 25_000).toISOString(),
      );
    }
  }
  const catalog = (await standApi(
    ctx,
    adminCookie,
    "GET",
    "/api/catalog?limit=100",
  )) as CatalogListResponse;
  const supportAccess = catalog.items.find((item) => item.code === "support-viewer");
  if (!supportAccess) throw new Error("Missing support access for the stand fixture");
  await seedOffboarding(ctx, adminCookie, await signInToStand(ctx, "alice"), supportAccess.id);
  await waitForSeed("the expired grant to be revoked by the worker", expiryRecorded, 100_000);
}

async function standSeed(ctx: StandContext, screenshots = false): Promise<void> {
  const cookie = await signInToStand(ctx, STAND_ADMIN_USER);

  // Fixture users sign in below and have no invitation: the stand admits their email domain.
  const admin = (await standApi(ctx, cookie, "GET", "/api/admin/settings")) as {
    settings: { registration: { mode: string; allowedDomains: string[] } };
    revision: number;
  };
  const { mode, allowedDomains } = admin.settings.registration;
  if (mode !== "domain" || allowedDomains.join(",") !== STAND_TEST_DOMAIN) {
    await standApi(ctx, cookie, "PUT", "/api/admin/settings", {
      settings: { registration: { mode: "domain", allowedDomains: [STAND_TEST_DOMAIN] } },
      revision: admin.revision,
    });
  }

  const catalog = (await standApi(
    ctx,
    cookie,
    "GET",
    `/api/admin/catalog?system=${STAND_SEED_SYSTEM}&limit=100`,
  )) as { items: SeedCatalogItem[]; nextCursor: string | null };
  if (catalog.nextCursor !== null) {
    throw new Error("Seeded system has more than 100 entitlements; seed skipped");
  }
  const items = catalog.items;
  let created = 0;
  for (const { termPolicy = "class", ...definition } of STAND_SEED_ENTITLEMENTS) {
    const existing = items.find((item) => item.code === definition.code);
    if (existing) {
      if (definition.details) {
        const path = `/api/admin/entitlements/${existing.id}`;
        const current = (await standApi(ctx, cookie, "GET", path)) as AdminEntitlementDetail;
        if (!current.details) {
          await standApi(ctx, cookie, "PATCH", path, {
            revision: current.revision,
            details: definition.details,
          });
        }
      }
      continue;
    }
    items.push(
      (await standApi(ctx, cookie, "POST", "/api/admin/entitlements", {
        system: STAND_SEED_SYSTEM,
        ...definition,
        termPolicy,
        isRequestable: true,
        reconcileMode: "observe",
      })) as SeedCatalogItem,
    );
    created += 1;
  }

  const directory = (await standApi(
    ctx,
    cookie,
    "GET",
    "/api/people?limit=100",
  )) as PeopleListResponse;
  const people = new Map(directory.items.map((person) => [person.login, person]));
  const sessions = new Map([[STAND_ADMIN_USER, cookie]]);
  for (const [login, profile] of Object.entries(STAND_SEED_PROFILES)) {
    let person = people.get(login);
    if (!person) {
      const session = await signInToStand(ctx, login);
      sessions.set(login, session);
      const me = (await standApi(ctx, session, "GET", "/api/me")) as MeResponse;
      if (me.person.login !== login) {
        throw new Error(`Expected person ${login} after sign-in, got ${me.person.login}`);
      }
      person = me.person;
      people.set(login, person);
    }
    if (!person.team || !person.title) {
      await standApi(ctx, cookie, "PATCH", `/api/admin/people/${person.id}`, {
        ...(!person.team ? { team: profile.team } : {}),
        ...(!person.title ? { title: profile.title } : {}),
      });
    }
  }

  const personIds = (logins: readonly string[]) =>
    logins.map((login) => {
      const person = people.get(login);
      if (!person) {
        throw new Error(`Owner ${login} has no person row`);
      }
      return person.id;
    });
  const currentSystemOwners = (items[0]?.owners ?? []).filter((owner) => owner.inherited);
  let ownersSet = 0;
  if (!samePeople(STAND_SEED_SYSTEM_OWNERS, currentSystemOwners)) {
    await standApi(ctx, cookie, "PUT", `/api/admin/systems/${STAND_SEED_SYSTEM}/owners`, {
      personIds: personIds(STAND_SEED_SYSTEM_OWNERS),
    });
    ownersSet += 1;
  }
  for (const [code, logins] of Object.entries(STAND_SEED_ENTITLEMENT_OWNERS)) {
    const item = items.find((entry) => entry.code === code);
    if (
      !item ||
      samePeople(
        logins,
        item.owners.filter((owner) => !owner.inherited),
      )
    ) {
      continue;
    }
    await standApi(ctx, cookie, "PUT", `/api/admin/entitlements/${item.id}/owners`, {
      personIds: personIds(logins),
    });
    ownersSet += 1;
  }

  // Seeded data stands in for the first setup, so E2E scenarios and screenshots skip the wizard.
  await standApi(ctx, cookie, "POST", "/api/admin/setup/complete");
  const bobCookie = sessions.get("bob") ?? (await signInToStand(ctx, "bob"));
  await seedBobAccess(ctx, cookie, bobCookie, STAND_BOB_ACCESS);
  if (screenshots) await seedLifecycleMetrics(ctx, cookie, bobCookie);
  console.log(
    `Seed complete: ${created} entitlements created, ${STAND_SEED_ENTITLEMENTS.length - created} already present, ${ownersSet} owner assignments updated, initial setup finished.`,
  );
}

const STAND_EMAIL_REQUEST_ENTITLEMENT = "qa-team";

// The link in the text part opens the request the email is about.
export function isEmailAboutRequest(text: string, requestId: number): boolean {
  return new RegExp(`/requests/${requestId}(?!\\d)`).test(text);
}

// Submits a request as a member who does not hold the entitlement: the author gets a dopusk email.
// Keycloak mail shares the sender, so dopusk mail is told apart by its notification Message-ID.
async function verifyDopuskEmail(ctx: StandContext): Promise<void> {
  const mailpitApi = `http://127.0.0.1:${ctx.mailpitPort}/api/v1`;

  await standSeed(ctx);
  const adminCookie = await signInToStand(ctx, STAND_ADMIN_USER);
  const catalog = (await standApi(
    ctx,
    adminCookie,
    "GET",
    `/api/admin/catalog?system=${STAND_SEED_SYSTEM}&limit=100`,
  )) as { items: SeedCatalogItem[] };
  const entitlement = catalog.items.find((item) => item.code === STAND_EMAIL_REQUEST_ENTITLEMENT);
  if (!entitlement) {
    throw new Error(`Entitlement ${STAND_EMAIL_REQUEST_ENTITLEMENT} is missing after the seed`);
  }

  const cookie = await signInToStand(ctx, STAND_TEST_USER);
  const cleared = await fetch(`${mailpitApi}/messages`, { method: "DELETE" });
  if (!cleared.ok) {
    throw new Error(`Mailpit refused to clear its messages: HTTP ${cleared.status}`);
  }
  const created = (await standApi(ctx, cookie, "POST", "/api/requests", {
    justification: "Stand check of participant emails",
    items: [{ entitlementId: entitlement.id }],
  })) as { id: number };

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const mailRes = await fetch(`${mailpitApi}/messages`);
    if (mailRes.ok) {
      const data = (await mailRes.json()) as {
        messages?: Array<{
          ID?: string;
          MessageID?: string;
          Subject?: string;
          To?: Array<{ Address?: string }>;
        }>;
      };
      let found: { Subject?: string } | undefined;
      for (const m of data.messages ?? []) {
        if (
          !(m.MessageID ?? "").startsWith("notification.") ||
          !(m.To ?? []).some((recipient) => recipient.Address === STAND_TEST_USER_EMAIL)
        ) {
          continue;
        }
        const detailRes = await fetch(`${mailpitApi}/message/${m.ID}`);
        if (!detailRes.ok) {
          continue;
        }
        const detail = (await detailRes.json()) as { Text?: string };
        if (isEmailAboutRequest(detail.Text ?? "", created.id)) {
          found = m;
          break;
        }
      }
      if (found) {
        await standApi(ctx, cookie, "POST", `/api/requests/${created.id}/cancel`, {}).catch(
          (error: unknown) =>
            console.warn(`Could not cancel smoke request ${created.id}: ${error}`),
        );
        console.log(
          `PASS mailpit-dopusk-email (to=${STAND_TEST_USER_EMAIL}, subject="${found.Subject ?? ""}")`,
        );
        return;
      }
    }
    await Bun.sleep(500);
  }
  throw new Error(
    `Timed out waiting for a dopusk email to ${STAND_TEST_USER_EMAIL} in Mailpit (request ${created.id}); see the worker logs and notify.email in the stand config`,
  );
}

async function main(): Promise<void> {
  const [command, ...rest] = Bun.argv.slice(2);
  const ctx = getContext();

  switch (command) {
    case "up":
      await standUp(ctx);
      break;
    case "down":
      standDown(ctx);
      break;
    case "reset":
      await standReset(ctx);
      break;
    case "clock":
      standClock(ctx, rest[0]);
      break;
    case "verify":
      await standVerify(ctx);
      break;
    case "seed":
      await standSeed(ctx, rest.includes("--screenshots"));
      break;
    default:
      console.error("Usage: bun run scripts/stand.ts <up|down|reset|clock|verify|seed>");
      process.exitCode = 1;
  }
}

if (import.meta.main) {
  await main();
}
