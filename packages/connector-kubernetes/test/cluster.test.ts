import { expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { createKubernetesConnector } from "../src";
import { createKubernetesStub } from "../testing";

const ref = { object: "cluster", level: "view" };
const account = { externalId: "oidc:example-user", login: "oidc:example-user" };
const apiGroup = "rbac.authorization.k8s.io";
const collection = `/apis/${apiGroup}/v1/clusterrolebindings`;

it("refuses a disabled cluster scope before HTTP and leaves it out of the snapshot", async () => {
  const stub = createKubernetesStub();
  const connector = createKubernetesConnector(
    {
      ...stub,
      connection: { ...stub.connection, scope: { namespaces: ["team-a"], cluster: false } },
    },
    { fetch: stub.fetch },
  );
  const denied = { kind: "permanent", reason: "system_denied" };
  await expect(connector.listMembers(ref.object)).rejects.toMatchObject(denied);
  await expect(connector.grant(account, ref)).rejects.toMatchObject(denied);
  await expect(connector.revoke(account, ref)).rejects.toMatchObject(denied);
  expect(stub.requests).toEqual([]);
  expect(await connector.listObjects()).not.toContainEqual(
    expect.objectContaining({ externalId: "cluster" }),
  );
  await connector.check();
  expect(stub.requests.some((request) => request.includes(collection))).toBe(false);
});

it("uses the cluster ladder and leaves foreign and system bindings in place", async () => {
  const hash = createHash("sha256").update(account.externalId).digest("hex").slice(0, 16);
  const labels = {
    "app.kubernetes.io/managed-by": "dopusk",
    "dopusk.dev/subject": hash,
    "dopusk.dev/level": "view",
  };
  const user = { apiGroup, kind: "User", name: account.externalId };
  const stub = createKubernetesStub({
    clusterAccess: true,
    bindings: [
      {
        metadata: { name: "foreign-binding", labels, uid: "foreign-binding", resourceVersion: "1" },
        roleRef: { apiGroup, kind: "ClusterRole", name: "view" },
        subjects: [user],
      },
      {
        metadata: {
          name: `dopusk-admin-${hash}`,
          labels: { ...labels, "dopusk.dev/level": "admin" },
          uid: "outside-ladder",
          resourceVersion: "1",
        },
        roleRef: { apiGroup, kind: "ClusterRole", name: "admin" },
        subjects: [user],
      },
      {
        metadata: { name: "system:discovery", labels: {} },
        roleRef: { apiGroup, kind: "ClusterRole", name: "view" },
        subjects: [{ apiGroup, kind: "Group", name: "system:authenticated" }],
      },
    ],
    pageSize: 1,
  });
  const connector = createKubernetesConnector(
    {
      ...stub,
      connection: {
        ...stub.connection,
        scope: { namespaces: ["team-a"], cluster: true },
        levels: ["admin"],
        clusterLevels: ["view", "edit"],
      },
    },
    { fetch: stub.fetch },
  );
  expect(connector.describe().levels?.(ref.object)).toEqual(["view", "edit"]);
  expect(connector.describe().levels?.("ns:team-a")).toEqual(["admin"]);
  expect(connector.describe().externalRef.meta()?.linkedMemberImportScope).toContain(ref.object);
  await expect(connector.grant(account, { ...ref, level: "admin" })).rejects.toMatchObject({
    kind: "permanent",
    reason: "system_denied",
  });
  expect(stub.requests).toEqual([]);

  await expect(connector.grant(account, ref)).resolves.toEqual({ result: "changed" });
  expect(stub.requests.some((request) => request.startsWith("DELETE "))).toBe(false);
  stub.requests.length = 0;
  await expect(connector.grant(account, ref, { level: "edit" })).resolves.toEqual({
    result: "changed",
  });
  expect(stub.requests.filter((request) => /^(POST|DELETE) /.test(request))).toEqual([
    `POST ${collection}`,
    expect.stringMatching(/^DELETE .*\/clusterrolebindings\/dopusk-view-/),
  ]);
  expect(await connector.listMembers(ref.object)).toEqual([
    { account, attrs: { level: "edit", unmanaged: true } },
  ]);
  expect(await connector.listObjects()).toContainEqual({
    kind: "group",
    externalId: "cluster",
    name: "Cluster",
    attrs: {
      groupBindings: [{ group: "system:authenticated", level: "view" }],
      unmanagedBindingCount: 2,
    },
  });

  stub.requests.length = 0;
  await expect(connector.revoke(account, ref)).rejects.toMatchObject({
    kind: "permanent",
    reason: "unmanaged_access",
    message: expect.stringContaining("foreign-binding"),
  });
  expect(stub.requests.filter((request) => request.startsWith("DELETE "))).toEqual([
    expect.stringMatching(/^DELETE .*\/clusterrolebindings\/dopusk-edit-/),
  ]);
  expect(await connector.listMembers(ref.object)).toEqual([
    { account, attrs: { level: "view", unmanaged: true } },
  ]);
});

it("requires the cluster admission policy and defaults to the view ladder", async () => {
  for (const fence of [true, false]) {
    const stub = createKubernetesStub({
      clusterAccess: true,
      missingFence: fence ? undefined : "cluster",
    });
    const connector = createKubernetesConnector(
      {
        ...stub,
        connection: { ...stub.connection, scope: { namespaces: ["team-a"], cluster: true } },
      },
      { fetch: stub.fetch },
    );
    expect(connector.describe().levels?.(ref.object)).toEqual(["view"]);
    const check = await connector.check();
    expect(check.error?.code).toBe(fence ? undefined : "system_denied");
    expect(
      stub.requests.filter((request) => request === `POST ${collection}?dryRun=All`),
    ).toHaveLength(2);
  }
});
