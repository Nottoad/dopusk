export interface HttpResponse<T = unknown> {
  status: number;
  ok: boolean;
  data: T;
  rawText: string;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const TOKEN_PATH = "/protocol/openid-connect/token";

// Passes reads and sign-in through; rejects every other write before it leaves the process.
export function readOnlyFetch(inner: FetchLike): FetchLike {
  return async (url, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const isRead = method === "GET" || method === "HEAD";
    if (!isRead && !new URL(url).pathname.endsWith(TOKEN_PATH)) {
      throw new Error(`Refused a ${method} call: this run must not write`);
    }
    return inner(url, init);
  };
}

// One sign-in serves the calls of a run; a failed sign-in is not kept.
export function cachedToken(
  getToken: () => Promise<string>,
  ttlMs: number,
  now: () => number = Date.now,
): () => Promise<string> {
  let cached: { at: number; token: Promise<string> } | undefined;
  return () => {
    if (!cached || now() - cached.at > ttlMs) {
      const token = getToken();
      cached = { at: now(), token };
      token.catch(() => {
        if (cached?.token === token) cached = undefined;
      });
    }
    return cached.token;
  };
}

async function requestToken(
  params: { baseUrl: string; realm: string; fetch?: FetchLike },
  form: Record<string, string>,
  label: string,
): Promise<string> {
  const fetchFn = params.fetch ?? fetch;
  const res = await fetchFn(
    `${params.baseUrl}/realms/${encodeURIComponent(params.realm)}${TOKEN_PATH}`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form),
    },
  );
  if (!res.ok) {
    throw new Error(`Keycloak ${label} token request failed with HTTP ${res.status}`);
  }
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) {
    throw new Error(`Keycloak ${label} token response missing access_token`);
  }
  return body.access_token;
}

export function requestPasswordToken(params: {
  baseUrl: string;
  realm: string;
  clientId: string;
  username: string;
  password: string;
  fetch?: FetchLike;
}): Promise<string> {
  return requestToken(
    params,
    {
      grant_type: "password",
      client_id: params.clientId,
      username: params.username,
      password: params.password,
    },
    "password",
  );
}

export function requestClientCredentialsToken(params: {
  baseUrl: string;
  realm: string;
  clientId: string;
  clientSecret: string;
  fetch?: FetchLike;
}): Promise<string> {
  return requestToken(
    params,
    {
      grant_type: "client_credentials",
      client_id: params.clientId,
      client_secret: params.clientSecret,
    },
    "client_credentials",
  );
}

export class KeycloakAdminClient {
  private readonly baseUrl: string;
  private readonly realm: string;
  private readonly getToken: () => Promise<string>;
  private readonly fetchFn: FetchLike;

  constructor(
    baseUrl: string,
    realm: string,
    getToken: () => Promise<string>,
    fetchFn: FetchLike = fetch,
  ) {
    this.baseUrl = baseUrl;
    this.realm = realm;
    this.getToken = getToken;
    this.fetchFn = fetchFn;
  }

  async request<T = unknown>(path: string, init?: RequestInit): Promise<HttpResponse<T>> {
    const token = await this.getToken();
    const res = await this.fetchFn(
      `${this.baseUrl}/admin/realms/${encodeURIComponent(this.realm)}${path}`,
      {
        ...init,
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          ...(init?.headers ?? {}),
        },
      },
    );
    const rawText = await res.text();
    let data = rawText as T;
    if (rawText.length > 0) {
      try {
        data = JSON.parse(rawText) as T;
      } catch {
        // Keep rawText when response is plain text.
      }
    } else {
      data = null as T;
    }
    return { status: res.status, ok: res.ok, data, rawText };
  }

  // Every page of a list: Keycloak caps an unpaged list, and a role missed here is a role left unforbidden.
  async list<T>(path: string, pageSize = 100): Promise<T[]> {
    const separator = path.includes("?") ? "&" : "?";
    const all: T[] = [];
    for (let first = 0; ; first += pageSize) {
      const page = await this.expectOk<T[]>(`${path}${separator}first=${first}&max=${pageSize}`);
      all.push(...page);
      if (page.length < pageSize) return all;
    }
  }

  async expectOk<T = unknown>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.request<T>(path, init);
    if (!res.ok) {
      throw new Error(
        `Keycloak Admin API ${init?.method ?? "GET"} ${path} failed: HTTP ${res.status} ${res.rawText}`,
      );
    }
    return res.data;
  }
}
