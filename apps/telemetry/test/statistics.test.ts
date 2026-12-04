import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { createTestHarness } from "wrangler";
import handler from "../src/index.ts";
import example from "./fixtures/report.v1.json" with { type: "json" };

const server = createTestHarness({
  workers: [{ configPath: new URL("../wrangler.toml", import.meta.url) }],
});
const receiver = server.getWorker<Env>();
const settings = {
  ACCESS_TEAM_DOMAIN: "https://example.cloudflareaccess.com",
  ACCESS_AUD: "fixture-statistics",
};
const certsUrl = `${settings.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`;
const keyId = "fixture-key";
const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
let env: Env;
let trusted: CryptoKeyPair;
let untrusted: CryptoKeyPair;
let keyRequests = 0;

before(async () => {
  await server.listen();
  await receiver.applyD1Migrations("DB");
  env = await receiver.getEnv();

  const keySettings = {
    ...algorithm,
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
  };
  [trusted, untrusted] = await Promise.all([
    crypto.subtle.generateKey(keySettings, true, ["sign", "verify"]),
    crypto.subtle.generateKey(keySettings, true, ["sign", "verify"]),
  ]);
  const publicKey = await crypto.subtle.exportKey("jwk", trusted.publicKey);
  const localFetch = globalThis.fetch;
  mock.method(globalThis, "fetch", async (input: Request | URL | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.href === certsUrl) {
      keyRequests++;
      return Response.json({ keys: [{ ...publicKey, kid: keyId }] });
    }
    if (url.href === "https://unavailable.cloudflareaccess.com/cdn-cgi/access/certs") {
      return new Response(null, { status: 503 });
    }
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    return localFetch(input, init);
  });
});

after(async () => {
  mock.restoreAll();
  await server.close();
});

async function signedToken(
  claims: Partial<{ iss: string; aud: string[]; exp: number; nbf: number }> = {},
  key = trusted.privateKey,
) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: keyId })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: settings.ACCESS_TEAM_DOMAIN,
      aud: [settings.ACCESS_AUD],
      nbf: now - 60,
      exp: now + 300,
      ...claims,
    }),
  ).toString("base64url");
  const data = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(data));
  return `${data}.${Buffer.from(signature).toString("base64url")}`;
}

function page(token?: string, path = "/", bindings: Partial<typeof settings> = settings) {
  const headers = token ? { "Cf-Access-Jwt-Assertion": token } : undefined;
  return handler.fetch(
    new Request(new URL(path, "https://telemetry.example.com").href, { headers }),
    {
      ...env,
      ...bindings,
    },
  );
}

async function assertHidden(response: Response) {
  assert.equal(response.status, 404);
  assert.equal(await response.text(), "");
  assert.equal(response.headers.get("location"), null);
}

test("statistics return 404 on both paths without an Access assertion", async () => {
  await assertHidden(await page());
  await assertHidden(await page(undefined, "/ru/"));
});

test("statistics reject an untrusted signature", async () => {
  await assertHidden(await page(await signedToken({}, untrusted.privateKey)));
});

test("statistics reject a different audience signed by the trusted key", async () => {
  await assertHidden(await page(await signedToken({ aud: ["fixture-other-app"] })));
});

test("statistics reject an expired token even with clock skew", async () => {
  await assertHidden(await page(await signedToken({ exp: Math.floor(Date.now() / 1000) - 60 })));
});

test("statistics enforce the issuer and when the token becomes valid", async () => {
  await assertHidden(await page(await signedToken({ iss: "https://other.cloudflareaccess.com" })));
  await assertHidden(await page(await signedToken({ nbf: Math.floor(Date.now() / 1000) + 60 })));
});

test("statistics stay hidden if either Access setting is missing", async () => {
  const token = await signedToken();
  await assertHidden(await page(token, "/", { ACCESS_AUD: settings.ACCESS_AUD }));
  await assertHidden(
    await page(token, "/ru/", { ACCESS_TEAM_DOMAIN: settings.ACCESS_TEAM_DOMAIN }),
  );
});

test("a valid assertion sees private aggregate counts in both languages", async () => {
  const { installationId, ...body } = example;
  const ids = [installationId, ...Array.from({ length: 4 }, () => crypto.randomUUID())];
  const insert = env.DB.prepare("INSERT INTO report VALUES (?, date('now', ?), 1, ?, ?)");
  const report = (version: string | null, deployment: string, connectors: Record<string, string>) =>
    JSON.stringify({ ...body, version, deployment, connectors });
  await env.DB.batch([
    insert.bind(ids[0], "-45 days", report("2026.1.99", "helm", {}), "DE"),
    insert.bind(ids[0], "-1 day", report("2026.12.3", "compose", { keycloak: "1-10" }), "DE"),
    insert.bind(ids[1], "-7 days", report("2026.12.3", "compose", {}), "FR"),
    insert.bind(ids[1], "-1 day", report("2026.12.4", "helm", { gitlab: "1-10" }), "FR"),
    insert.bind(ids[2], "-30 days", report(null, "compose", { kubernetes: "0" }), null),
    insert.bind(ids[3], "-31 days", report("2026.1.99", "other", {}), "DE"),
    insert.bind(ids[4], "0 days", report("2026.1.99", "other", {}), "DE"),
  ]);

  const token = await signedToken({ nbf: Math.floor(Date.now() / 1000) + 20 });
  const response = await page(token);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex");
  assert.equal(response.headers.get("content-language"), "en");
  assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'none'/u);

  const html = await response.text();
  assert.match(html, /<dt>Last day<\/dt><dd>2<\/dd>/u);
  assert.match(html, /<dt>Last 7 days<\/dt><dd>2<\/dd>/u);
  assert.match(html, /<dt>Last 30 days<\/dt><dd>3<\/dd>/u);
  const daily = html.match(/<section aria-labelledby="daily">([\s\S]*?)<\/section>/u)?.[1];
  assert.ok(daily);
  assert.equal((daily.match(/<tr><th scope="row">/gu) ?? []).length, 30);
  assert.match(daily, /<td>2<\/td>/u);
  const weekly = html.match(/<section aria-labelledby="weekly">([\s\S]*?)<\/section>/u)?.[1];
  assert.ok(weekly);
  assert.equal((weekly.match(/<td>1<\/td>/gu) ?? []).length, 2);
  assert.doesNotMatch(weekly, /<td>[2-9]<\/td>/u);
  assert.match(html, /<td>2026\.12\.3<\/td><td>1<\/td><td>50%<\/td>/u);
  assert.match(html, /<td>2026\.12\.4<\/td><td>1<\/td><td>50%<\/td>/u);
  for (const label of ["Helm", "France", "Keycloak", "GitLab"]) {
    assert.ok(html.includes(`<th scope="row">${label}</th><td>1</td>`));
  }
  assert.match(html, /<th scope="row">Docker Compose<\/th><td>2<\/td>/u);
  assert.match(html, /<h2 id="people">Users<\/h2>[\s\S]*?<td>3<\/td>/u);
  assert.match(html, /<h2 id="grants">Active grants<\/h2>[\s\S]*?<td>3<\/td>/u);
  assert.doesNotMatch(html, /2026\.1\.99|Kubernetes|<script\b/iu);
  for (const id of ids) assert.ok(!html.includes(id));

  const keyRequestsAfterFirstPage = keyRequests;
  const translated = await page(token, "/ru/");
  assert.equal(translated.status, 200);
  assert.equal(translated.headers.get("content-language"), "ru");
  assert.match(await translated.text(), /<html lang="ru">[\s\S]*Версии по дням/u);
  assert.equal(keyRequests, keyRequestsAfterFirstPage);
});

test("statistics stay hidden when the signing keys cannot be fetched", async () => {
  const issuer = "https://unavailable.cloudflareaccess.com";
  const token = await signedToken({ iss: issuer });
  await assertHidden(await page(token, "/", { ...settings, ACCESS_TEAM_DOMAIN: issuer }));
});

test("an authorized statistics request gets a private fallback when D1 fails", async () => {
  await env.DB.prepare("ALTER TABLE report RENAME TO unavailable_report").run();
  try {
    const response = await page(await signedToken(), "/ru/");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    assert.match(await response.text(), /Статистика использования временно недоступна/u);
  } finally {
    await env.DB.prepare("ALTER TABLE unavailable_report RENAME TO report").run();
  }
});
