import { redactSecrets } from "@dopusk/config";

export const DEFAULT_FAVICON_TIMEOUT_MS = 5000;
export const MAX_FAVICON_HTML_BYTES = 512 * 1024;
export const MAX_FAVICON_ICON_BYTES = 64 * 1024;
export const MAX_FAVICON_LINKS = 5;
const MAX_REDIRECTS = 5;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export type FaviconMimeType = "image/png" | "image/x-icon";

export type FetchFaviconResult =
  | {
      readonly ok: true;
      readonly icon: Uint8Array;
      readonly iconType: FaviconMimeType;
      readonly summary: string;
    }
  | {
      readonly ok: false;
      readonly summary: string;
    };

export type FaviconFetchFn = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface FetchSystemFaviconOptions {
  readonly fetch?: FaviconFetchFn;
  readonly timeoutMs?: number;
  readonly secretValues?: readonly string[];
}

function sanitizeSummary(text: string, secretValues: readonly string[]): string {
  return redactSecrets(text, secretValues)
    .replaceAll(/[\r\n]+/g, " ")
    .trim();
}

function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replace(/&#(\d+);/g, (match, dec) => {
      const cp = Number(dec);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
    })
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
    });
}

function parseLinkAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const start = tag.search(/\s/);
  if (start === -1) {
    return attrs;
  }
  for (const match of tag.slice(start).matchAll(attrRe)) {
    const name = match[1]?.toLowerCase();
    if (!name) continue;
    const rawValue = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[name] = decodeHtmlEntities(rawValue.trim());
  }
  return attrs;
}

function isSupportedIconRel(rel: string | undefined): boolean {
  if (!rel) return false;
  const tokens = rel.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.includes("icon") || tokens.includes("apple-touch-icon");
}

export function extractFaviconLinksFromHtml(
  html: string,
  pageUrl: URL,
  allowedOrigin: string,
): URL[] {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");

  const links: URL[] = [];
  const seen = new Set<string>();
  const linkRe = /<link\b[^>]*>/gi;

  for (const match of stripped.matchAll(linkRe)) {
    const attrs = parseLinkAttributes(match[0]);
    if (!isSupportedIconRel(attrs.rel)) {
      continue;
    }
    const href = attrs.href?.trim();
    if (!href || href.toLowerCase().startsWith("data:")) {
      continue;
    }

    let resolved: URL;
    try {
      resolved = new URL(href, pageUrl);
    } catch {
      continue;
    }
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      continue;
    }
    if (resolved.origin !== allowedOrigin) {
      continue;
    }

    const key = resolved.toString();
    if (!seen.has(key)) {
      seen.add(key);
      links.push(resolved);
      if (links.length >= MAX_FAVICON_LINKS) {
        break;
      }
    }
  }

  return links;
}

export function detectFaviconType(bytes: Uint8Array): FaviconMimeType | null {
  if (bytes.length >= PNG_MAGIC.length) {
    let isPng = true;
    for (let i = 0; i < PNG_MAGIC.length; i += 1) {
      if (bytes[i] !== PNG_MAGIC[i]) {
        isPng = false;
        break;
      }
    }
    if (isPng) {
      return "image/png";
    }
  }

  if (
    bytes.length >= 6 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    const count = (bytes[4] ?? 0) | ((bytes[5] ?? 0) << 8);
    if (count >= 1) {
      return "image/x-icon";
    }
  }

  return null;
}

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

async function fetchWithSameOriginRedirects(
  initialUrl: URL,
  allowedOrigin: string,
  fetchImpl: FaviconFetchFn,
  timeoutMs: number,
  acceptHeader: string,
): Promise<{ response: Response; finalUrl: URL }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetchImpl(currentUrl.toString(), {
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      headers: { Accept: acceptHeader },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.type === "opaqueredirect") {
      await response.body?.cancel().catch(() => {});
      throw new Error("Unexpected opaque redirect");
    }

    if (isRedirectStatus(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => {});
      if (!location) {
        throw new Error(`Redirect HTTP ${response.status} without Location`);
      }
      const nextUrl = new URL(location, currentUrl);
      if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
        throw new Error(`Disallowed redirect protocol ${nextUrl.protocol}`);
      }
      if (nextUrl.origin !== allowedOrigin) {
        throw new Error(`Redirect to another origin (${nextUrl.origin}) is forbidden`);
      }
      currentUrl = nextUrl;
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new Error("Too many redirects");
}

async function readBodyBytes(
  response: Response,
  maxBytes: number,
  rejectOnOverflow: boolean,
): Promise<Uint8Array> {
  if (rejectOnOverflow) {
    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const declaredLength = Number(contentLengthHeader);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        await response.body?.cancel().catch(() => {});
        throw new Error(`Response exceeds ${maxBytes} bytes`);
      }
    }
  }

  if (!response.body) {
    return new Uint8Array(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }

      if (total + value.byteLength > maxBytes) {
        await reader.cancel().catch(() => {});
        if (rejectOnOverflow) {
          throw new Error(`Response exceeds ${maxBytes} bytes`);
        }
        const remaining = maxBytes - total;
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          total += remaining;
        }
        break;
      }

      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function tryFetchIconUrl(
  url: URL,
  allowedOrigin: string,
  fetchImpl: FaviconFetchFn,
  timeoutMs: number,
): Promise<{ icon: Uint8Array; iconType: FaviconMimeType } | { error: string }> {
  let response: Response;
  try {
    ({ response } = await fetchWithSameOriginRedirects(
      url,
      allowedOrigin,
      fetchImpl,
      timeoutMs,
      "image/png, image/x-icon, image/vnd.microsoft.icon, */*",
    ));
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    return { error: `HTTP ${response.status}` };
  }

  let bytes: Uint8Array;
  try {
    bytes = await readBodyBytes(response, MAX_FAVICON_ICON_BYTES, true);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  const iconType = detectFaviconType(bytes);
  if (!iconType) {
    return { error: "unsupported icon format (expected PNG or ICO)" };
  }

  return { icon: bytes, iconType };
}

export async function fetchSystemFavicon(
  baseUrl: string,
  options: FetchSystemFaviconOptions = {},
): Promise<FetchFaviconResult> {
  const fetchImpl = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_FAVICON_TIMEOUT_MS;
  const secretValues = options.secretValues ?? [];

  let parsedBaseUrl: URL;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    return {
      ok: false,
      summary: sanitizeSummary("failed: invalid system baseUrl", secretValues),
    };
  }

  if (parsedBaseUrl.protocol !== "http:" && parsedBaseUrl.protocol !== "https:") {
    return {
      ok: false,
      summary: sanitizeSummary("failed: unsupported baseUrl protocol", secretValues),
    };
  }

  const allowedOrigin = parsedBaseUrl.origin;
  const attemptedUrls = new Set<string>();
  let lastError = "no valid PNG or ICO favicon found";

  try {
    const { response, finalUrl } = await fetchWithSameOriginRedirects(
      parsedBaseUrl,
      allowedOrigin,
      fetchImpl,
      timeoutMs,
      "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    );

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      lastError = `home page returned HTTP ${response.status}`;
    } else {
      const htmlBytes = await readBodyBytes(response, MAX_FAVICON_HTML_BYTES, false);
      const html = new TextDecoder().decode(htmlBytes);
      const candidates = extractFaviconLinksFromHtml(html, finalUrl, allowedOrigin);

      for (const candidate of candidates) {
        attemptedUrls.add(candidate.toString());
        const iconAttempt = await tryFetchIconUrl(candidate, allowedOrigin, fetchImpl, timeoutMs);
        if ("icon" in iconAttempt) {
          return {
            ok: true,
            icon: iconAttempt.icon,
            iconType: iconAttempt.iconType,
            summary: sanitizeSummary(
              `updated (${iconAttempt.iconType}, ${iconAttempt.icon.byteLength} bytes)`,
              secretValues,
            ),
          };
        }
        lastError = iconAttempt.error;
      }
    }
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
  }

  const fallbackUrl = new URL(`${baseUrl.replace(/\/+$/, "")}/favicon.ico`);
  if (!attemptedUrls.has(fallbackUrl.toString())) {
    const fallbackAttempt = await tryFetchIconUrl(fallbackUrl, allowedOrigin, fetchImpl, timeoutMs);
    if ("icon" in fallbackAttempt) {
      return {
        ok: true,
        icon: fallbackAttempt.icon,
        iconType: fallbackAttempt.iconType,
        summary: sanitizeSummary(
          `updated from /favicon.ico (${fallbackAttempt.iconType}, ${fallbackAttempt.icon.byteLength} bytes)`,
          secretValues,
        ),
      };
    }
    lastError = fallbackAttempt.error;
  }

  return {
    ok: false,
    summary: sanitizeSummary(`failed: ${lastError}`, secretValues),
  };
}
