import { generateKeyPairSync, verify } from "node:crypto";
import type { GitHubConnectorOptions } from "../src";

const INSTALLATION_ID = 101;
const CLIENT_ID = "Iv1.example";
const INSTALLATION_TOKEN = "test-installation-token";

export function createGitHubStub(now: () => number) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const requests: string[] = [];
  const json = (body: unknown, status = 200) => Response.json(body, { status });
  const alice = { id: 11, login: "alice" };
  const bob = { id: 12, login: "bob" };
  const carol = { id: 13, login: "carol" };
  const invite = { id: 901, login: carol.login, role: "direct_member" };
  const engineering = { name: "Engineering", slug: "engineering" };
  const operations = { name: "Operations", slug: "operations" };

  function isAppJwt(authorization: string | null): boolean {
    const bearer = authorization?.replace(/^Bearer /, "");
    const [header, claims, signature] = bearer?.split(".") ?? [];
    if (!header || !claims || !signature) return false;
    return (
      Buffer.from(header, "base64url").toString() ===
        JSON.stringify({ alg: "RS256", typ: "JWT" }) &&
      Buffer.from(claims, "base64url").toString() ===
        JSON.stringify({
          iss: CLIENT_ID,
          iat: Math.floor(now() / 1000) - 60,
          exp: Math.floor(now() / 1000) + 540,
        }) &&
      verify(
        "RSA-SHA256",
        Buffer.from(`${header}.${claims}`),
        publicKey,
        Buffer.from(signature, "base64url"),
      )
    );
  }

  const fetch: NonNullable<GitHubConnectorOptions["fetch"]> = async (url, init) => {
    const path = url.pathname;
    const method = init.method ?? "GET";
    requests.push(`${method} ${path}${url.search}`);
    const auth = new Headers(init.headers).get("authorization");
    if (path === "/orgs/example/installation" && method === "GET") {
      if (!isAppJwt(auth)) return json({}, 401);
      return json({
        id: INSTALLATION_ID,
        account: { login: "example", type: "Organization" },
        permissions: { members: "write" },
      });
    }
    if (path === `/app/installations/${INSTALLATION_ID}/access_tokens` && method === "POST") {
      if (!isAppJwt(auth)) return json({}, 401);
      if (init.body !== JSON.stringify({ permissions: { members: "read" } })) {
        return json({}, 422);
      }
      return json(
        {
          token: INSTALLATION_TOKEN,
          expires_at: new Date(now() + 3_600_000).toISOString(),
          permissions: { members: "read", metadata: "read" },
        },
        201,
      );
    }
    if (auth !== `Bearer ${INSTALLATION_TOKEN}`) return json({}, 401);
    if (method !== "GET") return json({}, 405);

    switch (path) {
      case "/orgs/example/members":
        switch (url.searchParams.get("role")) {
          case "admin":
            return json([alice]);
          case "member":
            return json([bob]);
          default:
            return json([alice, bob]);
        }
      case "/orgs/example/teams":
        return json([engineering, operations]);
      case "/orgs/example/teams/engineering":
        return json(engineering);
      case "/orgs/example/teams/operations":
        return json(operations);
      case "/orgs/example/invitations":
        return json([invite, { id: 902, login: null, role: "direct_member" }]);
      case "/orgs/example/teams/engineering/members":
        return json([
          { ...alice, role: "maintainer", inherited: false },
          { ...bob, role: "member", inherited: true },
        ]);
      case "/orgs/example/teams/engineering/invitations":
        return json([invite]);
      case "/orgs/example/teams/engineering/memberships/carol":
        return json({ state: "pending", role: "maintainer" });
      case "/users/carol":
        return json(carol);
      default:
        return json({}, 404);
    }
  };

  return {
    connection: { org: "example", clientId: CLIENT_ID },
    secrets: { privateKeyEnv: privateKey.export({ type: "pkcs1", format: "pem" }).toString() },
    requests,
    fetch,
  };
}
