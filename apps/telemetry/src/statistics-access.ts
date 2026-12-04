import { z } from "zod";

export type StatisticsAccessSettings = {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
};

const clockSkewSeconds = 30;
const keyCacheMs = 60_000;
const failedKeyCacheMs = 5_000;
const keyRequestTimeoutMs = 3_000;
const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const teamOrigin = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/;
const compactJwt = /^([\w-]+)\.([\w-]+)\.([\w-]+)$/;
const jwtHeader = z.strictObject({
  alg: z.literal("RS256"),
  kid: z.string().min(1),
  typ: z.literal("JWT").optional(),
});
const jwtClaims = z.object({
  iss: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  exp: z.number(),
  nbf: z.number().optional(),
});
const jwks = z.object({
  keys: z
    .array(
      z.object({
        kid: z.string().min(1),
        kty: z.literal("RSA"),
        alg: z.literal("RS256").optional(),
        use: z.literal("sig").optional(),
        n: z.string().min(1),
        e: z.string().min(1),
      }),
    )
    .nonempty(),
});

type CachedKeys = {
  issuer: string;
  expiresAt: number;
  keys: Promise<Map<string, CryptoKey> | undefined>;
};

let cached: CachedKeys | undefined;

function fromBase64Url(value: string) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (byte) =>
    byte.charCodeAt(0),
  );
}

async function fetchKeys(issuer: string) {
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`, {
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(keyRequestTimeoutMs),
  });
  if (!response.ok) throw new Error("Access signing keys unavailable");
  const { keys } = jwks.parse(await response.json());
  const imported = new Map<string, CryptoKey>();
  for (const { kid, ...jwk } of keys) {
    if (imported.has(kid)) throw new Error("Duplicate Access signing key");
    imported.set(kid, await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]));
  }
  return imported;
}

function signingKeys(issuer: string, ctx?: ExecutionContext) {
  const now = Date.now();
  if (cached?.issuer === issuer && now < cached.expiresAt) return cached.keys;

  const entry: CachedKeys = {
    issuer,
    expiresAt: now + keyRequestTimeoutMs,
    keys: fetchKeys(issuer)
      .catch(() => undefined)
      .then((keys) => {
        entry.expiresAt = Date.now() + (keys ? keyCacheMs : failedKeyCacheMs);
        return keys;
      }),
  };
  cached = entry;
  // Keep the initiating request alive if its client disconnects while others await the keys.
  ctx?.waitUntil(entry.keys);
  return entry.keys;
}

export async function hasStatisticsAccess(
  request: Request,
  { ACCESS_TEAM_DOMAIN: issuer, ACCESS_AUD: audience }: StatisticsAccessSettings,
  ctx?: ExecutionContext,
): Promise<boolean> {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!issuer || !teamOrigin.test(issuer) || !audience?.trim() || !token || token.length > 16_384) {
    return false;
  }

  try {
    const [, header, payload, signature] = compactJwt.exec(token) ?? [];
    if (!header || !payload || !signature) return false;

    const decoder = new TextDecoder("utf-8", { fatal: true });
    const { kid } = jwtHeader.parse(JSON.parse(decoder.decode(fromBase64Url(header))));
    const claims = jwtClaims.parse(JSON.parse(decoder.decode(fromBase64Url(payload))));
    const now = Date.now() / 1000;
    const matchesAudience = Array.isArray(claims.aud)
      ? claims.aud.includes(audience)
      : claims.aud === audience;
    if (
      claims.iss !== issuer ||
      !matchesAudience ||
      claims.exp <= now - clockSkewSeconds ||
      (claims.nbf !== undefined && claims.nbf > now + clockSkewSeconds)
    ) {
      return false;
    }

    const key = (await signingKeys(issuer, ctx))?.get(kid);
    return (
      key !== undefined &&
      (await crypto.subtle.verify(
        algorithm,
        key,
        fromBase64Url(signature),
        new TextEncoder().encode(`${header}.${payload}`),
      ))
    );
  } catch {
    return false;
  }
}
