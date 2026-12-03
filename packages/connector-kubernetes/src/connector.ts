import {
  type Connector,
  type ConnectorContext,
  ConnectorError,
  type ExternalMember,
  type ExternalObject,
  type MutationResult,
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

const managedByLabel = "app.kubernetes.io/managed-by";
const subjectLabel = "dopusk.dev/subject";
const levelLabel = "dopusk.dev/level";

interface NamespaceMemberships {
  readonly members: readonly ExternalMember[];
  readonly groupBindings: readonly { group: string; level: string }[];
  readonly unmanagedBindingCount: number;
}

function subjectHash(subject: string): string {
  return new Bun.CryptoHasher("sha256").update(subject).digest("hex").slice(0, 16);
}

function bindingName(level: string, hash: string): string {
  return `dopusk-${level}-${hash}`;
}

function bindsClusterRole(binding: RoleBinding): boolean {
  return binding.roleRef.kind === "ClusterRole" && binding.roleRef.apiGroup === rbacGroup;
}

function ownsBinding(binding: RoleBinding, subject: string, hash: string): boolean {
  const { labels, name } = binding.metadata;
  const level = binding.roleRef.name;
  const [principal] = binding.subjects;
  return (
    bindsClusterRole(binding) &&
    labels[managedByLabel] === "dopusk" &&
    labels[subjectLabel] === hash &&
    labels[levelLabel] === level &&
    name === bindingName(level, hash) &&
    binding.subjects.length === 1 &&
    principal?.apiGroup === rbacGroup &&
    principal.kind === "User" &&
    principal.name === subject
  );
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

  function subjectReason(subject: string): "protected_account" | "account_missing" | undefined {
    if (subject.startsWith("system:") || protectedSubjects.has(subject)) return "protected_account";
    if (!subject.startsWith(prefix) || subject.length <= prefix.length) return "account_missing";
  }

  function subjectError(reason: NonNullable<ReturnType<typeof subjectReason>>): ConnectorError {
    return new ConnectorError(
      "permanent",
      reason,
      reason === "protected_account"
        ? "Kubernetes subject is protected"
        : "Invalid Kubernetes subject",
    );
  }

  function requireNamespace(object: string): string {
    const namespace = scopedNamespace(object, connection);
    if (namespace === undefined) {
      throw new ConnectorError(
        "permanent",
        "system_denied",
        "Kubernetes namespace is outside scope",
      );
    }
    return namespace;
  }

  function mutationNamespace(ref: KubernetesExternalRef, level = ref.level): string {
    const namespace = requireNamespace(ref.object);
    if (!ladder.has(ref.level) || !ladder.has(level)) {
      throw new ConnectorError(
        "permanent",
        "system_denied",
        "Kubernetes role is outside the ladder",
      );
    }
    return namespace;
  }

  async function ownedBindings(
    namespace: string,
    subject: string,
    hash: string,
    allowMissingNamespace = false,
  ): Promise<readonly RoleBinding[]> {
    const bindings = await http.roleBindings(namespace, {
      labelSelector: `${managedByLabel}=dopusk,${subjectLabel}=${hash}`,
      allowMissingNamespace,
    });
    return bindings.filter((binding) => ownsBinding(binding, subject, hash));
  }

  async function removeBindings(bindings: readonly RoleBinding[]): Promise<boolean> {
    let changed = false;
    for (const binding of bindings) {
      if (await http.deleteRoleBinding(binding)) changed = true;
    }
    return changed;
  }

  function memberships(bindings: readonly RoleBinding[]): NamespaceMemberships {
    const users = new Map<string, { level: string; rank: number; unmanaged: boolean }>();
    const groups = new Map<string, Set<string>>();
    let unmanagedBindingCount = 0;
    for (const binding of bindings) {
      const { name: level } = binding.roleRef;
      const rank = ladder.get(level);
      if (!bindsClusterRole(binding) || rank === undefined) continue;
      const unmanaged = binding.metadata.labels[managedByLabel] !== "dopusk";
      if (unmanaged) unmanagedBindingCount += 1;
      for (const subject of binding.subjects) {
        const { name } = subject;
        if (subject.kind === "Group") {
          const levels = groups.get(name) ?? new Set<string>();
          levels.add(level);
          groups.set(name, levels);
          continue;
        }
        if (subject.kind !== "User" || subjectReason(name)) continue;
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
      return memberships(await http.roleBindings(requireNamespace(object))).members;
    },
    async ensureAccount(person) {
      const value = claim === "sub" ? person.externUid : person.email;
      if (!value) {
        throw new ConnectorError(
          "permanent",
          claim === "sub" ? "account_missing" : "email_missing",
          `Kubernetes account requires the ${claim} claim`,
        );
      }
      const externalId = `${prefix}${value}`;
      const reason = subjectReason(externalId);
      if (reason) throw subjectError(reason);
      return { result: "already", account: { externalId, login: externalId } };
    },
    async grant({ externalId }, ref, options): Promise<MutationResult> {
      const level = options?.level ?? ref.level;
      const namespace = mutationNamespace(ref, level);
      const reason = subjectReason(externalId);
      if (reason) throw subjectError(reason);

      if (!(await http.clusterRoleExists(level))) {
        throw new ConnectorError(
          "permanent",
          "role_missing",
          "Kubernetes ClusterRole was not found",
        );
      }
      const hash = subjectHash(externalId);
      const name = bindingName(level, hash);
      const bindings = await ownedBindings(namespace, externalId, hash);
      let desired = bindings.find((binding) => binding.metadata.name === name);
      let created = false;
      if (!desired) {
        const result = await http.createRoleBinding({
          metadata: {
            name,
            namespace,
            labels: { [managedByLabel]: "dopusk", [subjectLabel]: hash, [levelLabel]: level },
          },
          roleRef: { apiGroup: rbacGroup, kind: "ClusterRole", name: level },
          subjects: [{ apiGroup: rbacGroup, kind: "User", name: externalId }],
        });
        desired = result.binding;
        created = result.created;
        if (!ownsBinding(desired, externalId, hash)) {
          throw new ConnectorError(
            "permanent",
            "system_denied",
            "Kubernetes RoleBinding does not match the grant",
          );
        }
      }
      if (desired.metadata.deletionTimestamp) {
        throw new ConnectorError(
          "retryable",
          "system_unavailable",
          "Kubernetes RoleBinding is being deleted",
        );
      }
      const removed = await removeBindings(
        bindings.filter((binding) => binding.metadata.name !== name),
      );
      return { result: created || removed ? "changed" : "already" };
    },
    async revoke({ externalId }, ref): Promise<MutationResult> {
      const namespace = mutationNamespace(ref);
      const reason = subjectReason(externalId);
      if (reason === "account_missing") return { result: "already" };
      if (reason) throw subjectError(reason);

      const hash = subjectHash(externalId);
      const bindings = await ownedBindings(namespace, externalId, hash, true);
      const removed = await removeBindings(bindings);
      const remaining = await http.roleBindings(namespace, { allowMissingNamespace: true });
      const unmanaged = remaining.filter(
        (binding) =>
          bindsClusterRole(binding) &&
          ladder.has(binding.roleRef.name) &&
          binding.subjects.some(
            (subject) => subject.kind === "User" && subject.name === externalId,
          ) &&
          !ownsBinding(binding, externalId, hash),
      );
      if (unmanaged.length > 0) {
        throw new ConnectorError(
          "permanent",
          "unmanaged_access",
          `Kubernetes access remains through RoleBindings: ${unmanaged.map(({ metadata }) => metadata.name).join(", ")}`,
        );
      }
      if (remaining.some((binding) => ownsBinding(binding, externalId, hash))) {
        throw new ConnectorError(
          "retryable",
          "system_unavailable",
          "Kubernetes RoleBinding remains after deletion",
        );
      }
      return { result: removed ? "changed" : "already" };
    },
  };
}
