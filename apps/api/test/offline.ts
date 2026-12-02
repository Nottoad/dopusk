import { afterAll, beforeAll, expect } from "bun:test";

// The fictional IdP of api tests: the api may call it, but nothing answers in tests.
const TEST_IDP_HOSTS = new Set(["idp.example.com"]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 20;

// Containers, including the Keycloak sign-in fixture, and servers started by a test listen on loopback.
// `URL` has already canonicalized numeric forms (`127.1`, `0x7f.1`, `2130706433`) to dotted decimal.
export function isLoopbackUrl(url: URL): boolean {
  return (
    url.hostname === "localhost" ||
    url.hostname === "[::1]" ||
    /^127(\.\d{1,3}){3}$/.test(url.hostname)
  );
}

function requestUrl(input: string | URL | Request): URL {
  if (input instanceof Request) return new URL(input.url);
  return new URL(String(input));
}

// Blocks outbound fetch beyond loopback and the IdP for the calling test file and fails the file
// if anything else was called. Redirects are followed here, one hop at a time, so every hop passes
// the same check as the first request. Returns the recorded violations; only a test of the guard
// itself may clear them.
export function blockOutboundNetwork(): string[] {
  const blocked: string[] = [];
  let realFetch: typeof fetch | undefined;

  const assertAllowed = (url: URL): void => {
    if (isLoopbackUrl(url)) return;
    if (!TEST_IDP_HOSTS.has(url.hostname)) blocked.push(url.origin);
    throw new TypeError(`Outbound network is blocked in api tests: ${url.origin}`);
  };

  beforeAll(() => {
    const original = globalThis.fetch;
    realFetch = original;
    const guarded = async (
      input: string | URL | Request,
      init?: RequestInit,
    ): Promise<Response> => {
      let url = requestUrl(input);
      assertAllowed(url);
      const source = input instanceof Request ? input : undefined;
      if ((init?.redirect ?? source?.redirect ?? "follow") !== "follow") {
        return original(input, init);
      }

      let method = init?.method ?? source?.method ?? "GET";
      const headers = new Headers(init?.headers ?? source?.headers);
      const signal = init?.signal ?? source?.signal;
      // A body can be sent again on 307/308 only from a copy made before the first hop consumes it.
      const bodyCopy = init?.body === undefined && source?.body ? source.clone() : undefined;
      let sendsBody = method !== "GET" && method !== "HEAD";

      let response = await original(input, { ...init, redirect: "manual" });
      let hops = 0;
      while (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        if (location === null) break;
        if (hops === MAX_REDIRECTS) throw new TypeError("Too many redirects in api tests");
        hops += 1;
        const next = new URL(location, url);
        assertAllowed(next);
        await response.body?.cancel();

        if (
          response.status === 303 ||
          ((response.status === 301 || response.status === 302) && method === "POST")
        ) {
          if (method !== "HEAD") method = "GET";
          sendsBody = false;
          for (const name of [
            "content-encoding",
            "content-language",
            "content-location",
            "content-type",
          ]) {
            headers.delete(name);
          }
        }
        if (next.origin !== url.origin) headers.delete("authorization");
        const body = sendsBody
          ? (init?.body ?? (await bodyCopy?.clone().arrayBuffer()))
          : undefined;
        url = next;
        response = await original(next.href, {
          ...init,
          method,
          headers,
          body,
          signal,
          redirect: "manual",
        });
      }
      if (hops > 0) Object.defineProperty(response, "redirected", { value: true });
      return response;
    };
    globalThis.fetch = Object.assign(guarded, { preconnect: original.preconnect });
  });

  afterAll(() => {
    if (realFetch) globalThis.fetch = realFetch;
    expect(blocked).toEqual([]);
  });

  return blocked;
}
