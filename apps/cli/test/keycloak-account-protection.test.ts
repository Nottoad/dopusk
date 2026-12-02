import { afterAll, beforeAll, expect, test } from "bun:test";
import { type KeycloakFixture, startKeycloakFixture } from "@dopusk/connector-keycloak/testing";
import {
  KeycloakAdminClient,
  requestClientCredentialsToken,
  requestPasswordToken,
} from "../src/keycloak-setup/keycloak-http";
import { setupKeycloakPermissions } from "../src/keycloak-setup/setup-permissions";
import { verifyKeycloakPermissions } from "../src/keycloak-setup/verify-permissions";

let fixture: KeycloakFixture;
let admin: KeycloakAdminClient;
let service: KeycloakAdminClient;

beforeAll(async () => {
  fixture = await startKeycloakFixture();
  admin = new KeycloakAdminClient(fixture.baseUrl, fixture.realm, () =>
    requestPasswordToken({
      baseUrl: fixture.baseUrl,
      realm: "master",
      clientId: "admin-cli",
      username: "admin",
      password: "test-bootstrap-admin-password",
    }),
  );
  service = new KeycloakAdminClient(fixture.baseUrl, fixture.realm, () =>
    requestClientCredentialsToken({
      baseUrl: fixture.baseUrl,
      realm: fixture.realm,
      clientId: fixture.serviceClient.clientId,
      clientSecret: fixture.serviceClient.clientSecret,
    }),
  );
}, 120_000);

afterAll(async () => {
  await fixture?.stop();
}, 60_000);

test("protects accounts while allowing ordinary membership and denies privileged group membership", async () => {
  const users = await admin.expectOk<{ id: string; username: string }[]>("/users?max=100");
  const user = (name: string) => {
    const found = users.find((entry) => entry.username === name);
    if (!found) throw new Error(`Missing fixture user ${name}`);
    return found.id;
  };
  for (const name of ["fgap-ordinary", "fgap-privileged", "fgap-configured"]) {
    await admin.expectOk("/groups", { method: "POST", body: JSON.stringify({ name }) });
  }
  const groups = await admin.expectOk<{ id: string; name: string }[]>("/groups?max=100");
  const group = (name: string) => {
    const found = groups.find((entry) => entry.name === name);
    if (!found) throw new Error(`Missing group ${name}`);
    return found.id;
  };
  const ordinary = group("fgap-ordinary");
  const privileged = group("fgap-privileged");
  const configured = group("fgap-configured");
  const clients = await admin.expectOk<{ id: string; clientId: string }[]>("/clients?max=100");
  const rm = clients.find((client) => client.clientId === "realm-management");
  if (!rm) throw new Error("Missing realm-management client");
  const role = await admin.expectOk<{ id: string; name: string }>(
    `/clients/${rm.id}/roles/view-users`,
  );
  await admin.expectOk(`/groups/${privileged}/role-mappings/clients/${rm.id}`, {
    method: "POST",
    body: JSON.stringify([role]),
  });
  await admin.expectOk(`/users/${user("bob")}/groups/${privileged}`, { method: "PUT" });
  await admin.expectOk(`/users/${user("carol")}/role-mappings/clients/${rm.id}`, {
    method: "POST",
    body: JSON.stringify([role]),
  });

  const options = {
    serviceClientId: "dopusk-connector",
    protectedUsernames: ["break-glass"],
    protectedGroups: ["/fgap-configured"],
    forbiddenRealmRoleNames: ["realm-admin-custom"],
  };
  await setupKeycloakPermissions(admin, options);
  const dryRun = await setupKeycloakPermissions(admin, options, { dryRun: true });
  expect(dryRun.filter((step) => step.action !== "unchanged")).toEqual([]);
  const probes = await verifyKeycloakPermissions(admin, () => service, options);
  expect(probes.filter((probe) => probe.actual !== probe.expected)).toEqual([]);
  for (const username of ["break-glass", "bob", "carol"]) {
    const id = user(username);
    expect(
      (await service.request(`/users/${id}/groups/${ordinary}`, { method: "PUT" })).status,
    ).toBe(204);
    expect(
      (await service.request(`/users/${id}/groups/${ordinary}`, { method: "DELETE" })).status,
    ).toBe(204);
    expect(
      (
        await service.request(`/users/${id}`, {
          method: "PUT",
          body: JSON.stringify({ enabled: false }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await service.request(`/users/${id}/reset-password`, {
          method: "PUT",
          body: JSON.stringify({ type: "password", value: "test-password", temporary: true }),
        })
      ).status,
    ).toBe(403);
  }
  expect(
    (await service.request(`/users/${user("bob")}/groups/${privileged}`, { method: "DELETE" }))
      .status,
  ).toBe(403);
  expect(
    (await service.request(`/users/${user("alice")}/groups/${privileged}`, { method: "PUT" }))
      .status,
  ).toBe(403);
  expect(
    (await service.request(`/users/${user("alice")}/groups/${configured}`, { method: "PUT" }))
      .status,
  ).toBe(403);
}, 120_000);
