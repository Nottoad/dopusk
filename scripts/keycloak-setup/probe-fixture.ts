import type { KeycloakAdminClient } from "../../apps/cli/src/keycloak-setup/keycloak-http";

export const PROTECTED_PROBE = "dopusk-verify-protected";
export const UNPROTECTED_PROBE = "dopusk-verify-unprotected";
export const PRIVILEGED_GROUP = "dopusk-verify-privileged";

export async function ensureProbeFixture(admin: KeycloakAdminClient): Promise<void> {
  const users = new Map<string, { id: string; username: string; enabled?: boolean }>();
  for (const username of [PROTECTED_PROBE, UNPROTECTED_PROBE]) {
    const matches = await admin.list<{ id: string; username: string; enabled?: boolean }>(
      `/users?username=${encodeURIComponent(username)}&exact=true`,
    );
    let user = matches.find((entry) => entry.username === username);
    if (!user) {
      await admin.expectOk("/users", {
        method: "POST",
        body: JSON.stringify({ username, enabled: false }),
      });
      const created = await admin.list<{ id: string; username: string; enabled?: boolean }>(
        `/users?username=${encodeURIComponent(username)}&exact=true`,
      );
      user = created.find((entry) => entry.username === username);
    }
    if (user?.enabled !== false) throw new Error("Verification fixture user must be disabled");
    users.set(username, user);
  }
  const findGroup = () =>
    admin.list<{ id: string; name: string; path?: string }>(
      `/groups?search=${encodeURIComponent(PRIVILEGED_GROUP)}&exact=true`,
    );
  let groups = await findGroup();
  let group = groups.find((entry) => entry.path === `/${PRIVILEGED_GROUP}`);
  if (!group) {
    await admin.expectOk("/groups", {
      method: "POST",
      body: JSON.stringify({ name: PRIVILEGED_GROUP }),
    });
    groups = await findGroup();
    group = groups.find((entry) => entry.path === `/${PRIVILEGED_GROUP}`);
  }
  const clients = await admin.list<{ id: string; clientId: string }>(
    "/clients?clientId=realm-management",
  );
  const user = users.get(PROTECTED_PROBE);
  const client = clients.find((entry) => entry.clientId === "realm-management");
  if (!user || !group || !client) throw new Error("Verification fixture is missing");
  const [members, children, mappings, role] = await Promise.all([
    admin.list<{ id: string }>(`/groups/${group.id}/members`),
    admin.list<{ id: string }>(`/groups/${group.id}/children`),
    admin.expectOk<{
      realmMappings?: { name: string }[];
      clientMappings?: Record<string, { client: string; mappings?: { name: string }[] }>;
    }>(`/groups/${group.id}/role-mappings`),
    admin.expectOk<{ id: string; name: string }>(`/clients/${client.id}/roles/view-users`),
  ]);
  const clientMappings = Object.values(mappings.clientMappings ?? {});
  if (
    children.length > 0 ||
    members.some((member) => member.id !== user.id) ||
    (mappings.realmMappings?.length ?? 0) > 0 ||
    clientMappings.some(
      (mapping) =>
        mapping.client !== "realm-management" ||
        mapping.mappings?.some((entry) => entry.name !== role.name),
    )
  )
    throw new Error("Verification fixture group must be dedicated to the probe");
  if (
    !clientMappings.some(
      (mapping) =>
        mapping.client === "realm-management" &&
        mapping.mappings?.some((entry) => entry.name === role.name),
    )
  ) {
    await admin.expectOk(`/groups/${group.id}/role-mappings/clients/${client.id}`, {
      method: "POST",
      body: JSON.stringify([role]),
    });
  }
  if (!members.some((member) => member.id === user.id)) {
    await admin.expectOk(`/users/${user.id}/groups/${group.id}`, { method: "PUT" });
  }
}
