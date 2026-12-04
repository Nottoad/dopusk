import { expect, mock, test } from "bun:test";
import { runConnectorContract } from "@dopusk/connector-kit/testing";
import { createKubernetesConnector } from "../src";
import { KubernetesHttp } from "../src/http";
import { type KubernetesExternalRef, kubernetesConnectionSchema } from "../src/schema";
import { createKubernetesStub } from "../testing";

test("normalizes trailing slashes while retaining the Kubernetes API prefix", async () => {
  const stub = createKubernetesStub();
  const connection = kubernetesConnectionSchema.parse({
    ...stub.connection,
    server: "https://gateway.example.com/proxy//cluster///",
  });
  const fetch = mock((_url: URL) => Promise.resolve(Response.json({ gitVersion: "v1.35.0" })));
  const http = new KubernetesHttp(connection, "fixture", { fetch });
  expect(await http.version()).toBe("v1.35.0");
  expect(fetch.mock.calls.map(([url]) => url.pathname)).toEqual(["/proxy//cluster/version"]);
});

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
