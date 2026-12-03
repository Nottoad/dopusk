import {
  ConnectorError,
  type ConnectorErrorReason,
  ConnectorSecretRejectedError,
} from "@dopusk/connector-kit";
import { z } from "zod";
import type { KubernetesConnection } from "./schema";

export const rbacGroup = "rbac.authorization.k8s.io";
const rbacPath = `apis/${rbacGroup}/v1`;
const authorizationGroup = "authorization.k8s.io/v1";
const namedObject = z.object({ metadata: z.object({ name: z.string() }) });
const roleBindingSchema = z.object({
  metadata: z.object({
    name: z.string().min(1),
    namespace: z.string(),
    labels: z.record(z.string(), z.string()).default(() => ({})),
  }),
  roleRef: z.object({ apiGroup: z.string(), kind: z.string(), name: z.string() }),
  subjects: z.array(z.object({ kind: z.string(), name: z.string().min(1) })).default(() => []),
});
const roleBindingListSchema = z.object({
  metadata: z.object({ continue: z.string().optional() }),
  items: z.array(roleBindingSchema),
});
const rulesReviewSchema = z.object({
  status: z.object({
    incomplete: z.boolean(),
    evaluationError: z.string().optional(),
    resourceRules: z
      .array(
        z.object({
          verbs: z.array(z.string()),
          apiGroups: z.array(z.string()).default(() => []),
          resources: z.array(z.string()).default(() => []),
          resourceNames: z.array(z.string()).default(() => []),
        }),
      )
      .nullish(),
  }),
});
const accessReviewSchema = z.object({
  status: z.object({ allowed: z.boolean(), evaluationError: z.string().optional() }),
});
const versionSchema = z.object({ gitVersion: z.string().min(1) });

export type RoleBinding = z.output<typeof roleBindingSchema>;
export type ResourceRule = NonNullable<
  z.output<typeof rulesReviewSchema>["status"]["resourceRules"]
>[number];

export interface ResourceAttributes {
  readonly group?: string;
  readonly resource: string;
  readonly verb: string;
  readonly namespace?: string;
  readonly name?: string;
}

export interface KubernetesConnectorOptions {
  readonly fetch?: (url: URL, init: RequestInit & { tls?: { ca: string } }) => Promise<Response>;
  readonly requestTimeoutMs?: number;
}

interface RequestOptions {
  readonly body?: Record<string, unknown>;
  readonly notFound?: ConnectorErrorReason;
}

function invalidResponse(): ConnectorError {
  return new ConnectorError("retryable", "system_unavailable", "Invalid Kubernetes API response");
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  if (/^\d+$/.test(value)) {
    const delay = Number(value) * 1000;
    return Number.isSafeInteger(delay) ? delay : undefined;
  }
  const time = Date.parse(value);
  return Number.isFinite(time) ? Math.max(0, time - Date.now()) : undefined;
}

export class KubernetesHttp {
  private readonly base: URL;
  private readonly token: string;
  private readonly ca: string | undefined;
  private readonly fetcher: NonNullable<KubernetesConnectorOptions["fetch"]>;
  private readonly timeoutMs: number;

  constructor(
    connection: KubernetesConnection,
    token: string,
    options: KubernetesConnectorOptions,
  ) {
    this.base = new URL(`${connection.server.replace(/\/+$/, "")}/`);
    this.token = token;
    this.ca = connection.caCert;
    this.fetcher = options.fetch ?? globalThis.fetch;
    this.timeoutMs = options.requestTimeoutMs ?? 10_000;
  }

  private async request<T>(
    url: URL,
    schema: z.ZodType<T>,
    options: RequestOptions = {},
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetcher(url, {
        method: options.body ? "POST" : "GET",
        headers: {
          accept: "application/json",
          authorization: `Bearer ${this.token}`,
          ...(options.body ? { "content-type": "application/json" } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        redirect: "manual",
        signal: AbortSignal.timeout(this.timeoutMs),
        ...(this.ca ? { tls: { ca: this.ca } } : {}),
      });
    } catch {
      throw new ConnectorError("retryable", "system_unavailable", "Kubernetes API request failed");
    }

    if (!response.ok) {
      const { status, headers } = response;
      await response.body?.cancel().catch(() => undefined);
      if (status === 401) {
        throw new ConnectorSecretRejectedError("Kubernetes rejected the service account token");
      }
      const message = `Kubernetes API returned HTTP ${status}`;
      if (status === 410 || status === 429 || status >= 500) {
        throw new ConnectorError("retryable", "system_unavailable", message, {
          retryAfterMs: retryAfterMs(headers.get("retry-after")),
        });
      }
      throw new ConnectorError(
        "permanent",
        (status === 404 && options.notFound) || "system_denied",
        message,
      );
    }

    const body: unknown = await response.json().catch(() => {
      throw invalidResponse();
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw invalidResponse();
    return parsed.data;
  }

  async version(): Promise<string> {
    const { gitVersion } = await this.request(new URL("version", this.base), versionSchema);
    return gitVersion;
  }

  private async namedObjectExists(
    path: string,
    name: string,
    notFound: "group_missing" | "role_missing",
  ): Promise<boolean> {
    try {
      const url = new URL(`${path}/${encodeURIComponent(name)}`, this.base);
      const { metadata } = await this.request(url, namedObject, { notFound });
      if (metadata.name !== name) throw invalidResponse();
      return true;
    } catch (error) {
      if (error instanceof ConnectorError && error.reason === notFound) return false;
      throw error;
    }
  }

  namespaceExists(name: string): Promise<boolean> {
    return this.namedObjectExists("api/v1/namespaces", name, "group_missing");
  }

  clusterRoleExists(name: string): Promise<boolean> {
    return this.namedObjectExists(`${rbacPath}/clusterroles`, name, "role_missing");
  }

  async roleBindings(namespace: string): Promise<readonly RoleBinding[]> {
    const path = `${rbacPath}/namespaces/${encodeURIComponent(namespace)}/rolebindings`;
    const url = new URL(path, this.base);
    url.searchParams.set("limit", "500");
    const bindings: RoleBinding[] = [];
    const seenTokens = new Set<string>();
    for (;;) {
      const { items, metadata } = await this.request(url, roleBindingListSchema, {
        notFound: "group_missing",
      });
      if (items.some((binding) => binding.metadata.namespace !== namespace)) {
        throw invalidResponse();
      }
      bindings.push(...items);
      const token = metadata.continue;
      if (!token) return bindings;
      if (seenTokens.has(token)) throw invalidResponse();
      seenTokens.add(token);
      url.searchParams.set("continue", token);
    }
  }

  async rules(namespace: string): Promise<readonly ResourceRule[] | undefined> {
    const { status } = await this.request(
      new URL(`apis/${authorizationGroup}/selfsubjectrulesreviews`, this.base),
      rulesReviewSchema,
      {
        body: {
          apiVersion: authorizationGroup,
          kind: "SelfSubjectRulesReview",
          spec: { namespace },
        },
      },
    );
    if (status.incomplete || status.evaluationError) return undefined;
    return status.resourceRules ?? [];
  }

  async allowed(resourceAttributes: ResourceAttributes): Promise<boolean> {
    const { status } = await this.request(
      new URL(`apis/${authorizationGroup}/selfsubjectaccessreviews`, this.base),
      accessReviewSchema,
      {
        body: {
          apiVersion: authorizationGroup,
          kind: "SelfSubjectAccessReview",
          spec: { resourceAttributes },
        },
      },
    );
    if (status.evaluationError) throw invalidResponse();
    return status.allowed;
  }
}
