import { runConnectorContract } from "@dopusk/connector-kit/testing";
import { createKubernetesConnector } from "../src";
import type { KubernetesExternalRef } from "../src/schema";
import { createKubernetesStub } from "../testing";

runConnectorContract<KubernetesExternalRef>(({ failOnPage } = {}) => {
  const stub = createKubernetesStub({
    bindings: ["view", "edit"].map((level) => ({
      metadata: { name: `existing-${level}`, namespace: "team-a", labels: {} },
      roleRef: { apiGroup: "rbac.authorization.k8s.io", kind: "ClusterRole", name: level },
      subjects: [{ kind: "User", name: `oidc:example-${level}` }],
    })),
    pageSize: 1,
    failOnPage,
  });
  return {
    connector: createKubernetesConnector(
      { ...stub, connection: { ...stub.connection, scope: { namespaces: ["team-a", "missing"] } } },
      { fetch: stub.fetch },
    ),
    account: { externalId: "oidc:example-user" },
    ref: { object: "ns:team-a", level: "view" },
    missingAccount: { externalId: "nobody" },
    missingRef: { object: "ns:missing", level: "view" },
  };
});
