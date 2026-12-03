import {
  type Connector,
  type ConnectorContext,
  ConnectorError,
  type ExternalMember,
  type ExternalObject,
} from "@dopusk/connector-kit";
import { checkKubernetes } from "./check";
import {
  type KubernetesConnectorOptions,
  KubernetesHttp,
  type RoleBinding,
  rbacGroup,
} from "./http";
import {
  createKubernetesConnectorSchema,
  type KubernetesExternalRef,
  kubernetesConnectionSchema,
  scopedNamespace,
} from "./schema";

interface NamespaceMemberships {
  readonly members: readonly ExternalMember[];
  readonly groupBindings: readonly { group: string; level: string }[];
  readonly unmanagedBindingCount: number;
}

export function createKubernetesConnector(
  context: ConnectorContext,
  options: KubernetesConnectorOptions = {},
): Connector<KubernetesExternalRef> {
  const parsed = kubernetesConnectionSchema.safeParse(context.connection);
  if (!parsed.success) {
    throw new ConnectorError("permanent", "system_denied", "Invalid Kubernetes connection");
  }
  const connection = parsed.data;
  const token = context.secrets.tokenEnv;
  if (!token?.trim()) {
    throw new ConnectorError(
      "permanent",
      "system_denied",
      "Missing Kubernetes service account token",
    );
  }
  const schema = createKubernetesConnectorSchema(context.connection);
  const http = new KubernetesHttp(connection, token, options);
  const { claim, prefix } = connection.subject;
  const protectedSubjects = new Set(connection.protectedSubjects);
  const ladder = new Map(connection.levels.map((level, index) => [level, index]));

  function memberships(bindings: readonly RoleBinding[]): NamespaceMemberships {
    const users = new Map<string, { level: string; rank: number; unmanaged: boolean }>();
    const groups = new Map<string, Set<string>>();
    let unmanagedBindingCount = 0;
    for (const binding of bindings) {
      const { name: level, kind, apiGroup } = binding.roleRef;
      const rank = ladder.get(level);
      if (kind !== "ClusterRole" || apiGroup !== rbacGroup || rank === undefined) continue;
      const unmanaged = binding.metadata.labels["app.kubernetes.io/managed-by"] !== "dopusk";
      if (unmanaged) unmanagedBindingCount += 1;
      for (const subject of binding.subjects) {
        const { name } = subject;
        if (subject.kind === "Group") {
          const levels = groups.get(name) ?? new Set<string>();
          levels.add(level);
          groups.set(name, levels);
          continue;
        }
        if (
          subject.kind !== "User" ||
          name.length <= prefix.length ||
          !name.startsWith(prefix) ||
          name.startsWith("system:") ||
          protectedSubjects.has(name)
        ) {
          continue;
        }
        const previous = users.get(name);
        const highest = previous && previous.rank > rank ? previous : { level, rank };
        users.set(name, { ...highest, unmanaged: unmanaged || previous?.unmanaged === true });
      }
    }
    return {
      members: Array.from(users, ([name, { level, unmanaged }]) => ({
        account: { externalId: name, login: name },
        attrs: { level, unmanaged },
      })),
      groupBindings: Array.from(groups, ([group, levels]) =>
        Array.from(levels, (level) => ({ group, level })),
      ).flat(),
      unmanagedBindingCount,
    };
  }

  // TEMP(K2 stages reads, #89 K3, replace when grant and revoke are available).
  async function unsupportedMutation(): Promise<never> {
    throw new ConnectorError(
      "permanent",
      "system_denied",
      "Kubernetes membership changes are unavailable",
    );
  }

  return {
    describe: () => schema,
    check: () => checkKubernetes(http, connection, token),
    async listObjects(): Promise<readonly ExternalObject[]> {
      const objects: ExternalObject[] = [];
      const accounts = new Set<string>();
      for (const namespace of new Set(connection.scope.namespaces)) {
        if (!(await http.namespaceExists(namespace))) continue;
        const { members, groupBindings, unmanagedBindingCount } = memberships(
          await http.roleBindings(namespace),
        );
        objects.push({
          kind: "group",
          externalId: `ns:${namespace}`,
          name: namespace,
          attrs: { groupBindings, unmanagedBindingCount },
        });
        for (const { account } of members) accounts.add(account.externalId);
      }
      for (const level of connection.levels) {
        if (await http.clusterRoleExists(level)) {
          objects.push({ kind: "role", externalId: level, name: level, attrs: {} });
        }
      }
      for (const name of accounts) {
        objects.push({
          kind: "account",
          externalId: name,
          name,
          attrs: { login: name, [claim]: name.slice(prefix.length) },
        });
      }
      return objects;
    },
    async listMembers(object: string): Promise<readonly ExternalMember[]> {
      const namespace = scopedNamespace(object, connection);
      if (namespace === undefined) {
        throw new ConnectorError(
          "permanent",
          "system_denied",
          "Kubernetes namespace is outside scope",
        );
      }
      return memberships(await http.roleBindings(namespace)).members;
    },
    grant: unsupportedMutation,
    revoke: unsupportedMutation,
  };
}
