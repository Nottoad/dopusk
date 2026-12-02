export interface HttpResponse<T = unknown> {
  status: number;
  ok: boolean;
  data: T;
  rawText: string;
}

export async function requestPasswordToken(params: {
  baseUrl: string;
  realm: string;
  clientId: string;
  username: string;
  password: string;
}): Promise<string> {
  const res = await fetch(
    `${params.baseUrl}/realms/${encodeURIComponent(params.realm)}/protocol/openid-connect/token`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "password",
        client_id: params.clientId,
        username: params.username,
        password: params.password,
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`Keycloak password token request failed with HTTP ${res.status}`);
  }
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) {
    throw new Error("Keycloak password token response missing access_token");
  }
  return body.access_token;
}

export async function requestClientCredentialsToken(params: {
  baseUrl: string;
  realm: string;
  clientId: string;
  clientSecret: string;
}): Promise<string> {
  const res = await fetch(
    `${params.baseUrl}/realms/${encodeURIComponent(params.realm)}/protocol/openid-connect/token`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: params.clientId,
        client_secret: params.clientSecret,
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`Keycloak client_credentials token request failed with HTTP ${res.status}`);
  }
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) {
    throw new Error("Keycloak client_credentials response missing access_token");
  }
  return body.access_token;
}

export class KeycloakAdminClient {
  private readonly baseUrl: string;
  private readonly realm: string;
  private readonly getToken: () => Promise<string>;

  constructor(baseUrl: string, realm: string, getToken: () => Promise<string>) {
    this.baseUrl = baseUrl;
    this.realm = realm;
    this.getToken = getToken;
  }

  async request<T = unknown>(path: string, init?: RequestInit): Promise<HttpResponse<T>> {
    const token = await this.getToken();
    const res = await fetch(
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
