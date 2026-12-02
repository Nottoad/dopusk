import type { KeycloakAdminClient } from "../../apps/cli/src/keycloak-setup/keycloak-http";

export const PROTECTED_PROBE = "dopusk-verify-protected";
export const UNPROTECTED_PROBE = "dopusk-verify-unprotected";
export const PRIVILEGED_GROUP = "dopusk-verify-privileged";

export async function createProbeFixture(admin: KeycloakAdminClient): Promise<void> {
  for (const username of [PROTECTED_PROBE, UNPROTECTED_PROBE]) {
    await admin.expectOk("/users", {
      method: "POST",
      body: JSON.stringify({ username, enabled: false }),
    });
  }
  await admin.expectOk("/groups", {
    method: "POST",
    body: JSON.stringify({ name: PRIVILEGED_GROUP }),
  });
  const [users, groups, clients] = await Promise.all([
    admin.expectOk<{ id: string; username: string }[]>(
      `/users?username=${PROTECTED_PROBE}&exact=true`,
    ),
    admin.expectOk<{ id: string; name: string }[]>(`/groups?search=${PRIVILEGED_GROUP}&exact=true`),
    admin.expectOk<{ id: string; clientId: string }[]>("/clients?clientId=realm-management"),
  ]);
  const user = users.find((entry) => entry.username === PROTECTED_PROBE);
  const group = groups.find((entry) => entry.name === PRIVILEGED_GROUP);
  const client = clients.find((entry) => entry.clientId === "realm-management");
  if (!user || !group || !client) throw new Error("Verification fixture is missing");
  const role = await admin.expectOk<{ id: string; name: string }>(
    `/clients/${client.id}/roles/view-users`,
  );
  await admin.expectOk(`/groups/${group.id}/role-mappings/clients/${client.id}`, {
    method: "POST",
    body: JSON.stringify([role]),
  });
  await admin.expectOk(`/users/${user.id}/groups/${group.id}`, { method: "PUT" });
}
