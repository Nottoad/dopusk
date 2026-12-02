import {
  type FetchLike,
  KeycloakAdminClient,
  requestClientCredentialsToken,
} from "../../apps/cli/src/keycloak-setup/keycloak-http";

export interface CheckPermsConfig {
  baseUrl: string;
  realm: string;
  clientId: string;
  clientSecret: string;
  protectedUsernames: readonly string[];
  unprotectedUsername: string;
  testGroupName: string;
  forbiddenRealmRoleNames: readonly string[];
  forbiddenCompositeRoleNames: readonly string[];
  benignCompositeRoleNames: readonly string[];
  probeUnprotectedResetPassword?: boolean;
}

export interface ProbeResult {
  name: string;
  expectedStatus: number;
  actualStatus: number;
  passed: boolean;
}

export interface CheckPermsResult {
  passed: boolean;
  probes: ProbeResult[];
  unprotectedResetPasswordStatus: number | null;
}

interface ClientRepresentation {
  id: string;
  clientId: string;
}

interface GroupRepresentation {
  id: string;
  name: string;
}

interface RoleRepresentation {
  id: string;
  name: string;
}

interface UserRepresentation {
  id: string;
  username: string;
}

export async function checkKeycloakPerms(
  config: CheckPermsConfig,
  deps: { fetch?: FetchLike } = {},
): Promise<CheckPermsResult> {
  if (config.protectedUsernames.length === 0) {
    throw new Error("At least one protected username is required");
  }
  if (config.forbiddenRealmRoleNames.length === 0) {
    throw new Error("At least one forbidden realm role name is required");
  }
  if (config.forbiddenCompositeRoleNames.length === 0) {
    throw new Error("At least one forbidden composite role name is required");
  }
  if (config.benignCompositeRoleNames.length === 0) {
    throw new Error("At least one benign composite role name is required");
  }

  const serviceApi = new KeycloakAdminClient(
    config.baseUrl,
    config.realm,
    () =>
      requestClientCredentialsToken({
        baseUrl: config.baseUrl,
        realm: config.realm,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        fetch: deps.fetch,
      }),
    deps.fetch,
  );

  const clients = await serviceApi.expectOk<ClientRepresentation[]>(
    `/clients?clientId=${encodeURIComponent(config.clientId)}`,
  );
  const serviceClient = clients[0];
  if (!serviceClient) {
    throw new Error(`Service client ${config.clientId} not found`);
  }

  const rmClients = await serviceApi.expectOk<ClientRepresentation[]>(
    "/clients?clientId=realm-management",
  );
  const rmClient = rmClients[0];
  if (!rmClient) {
    throw new Error("realm-management client not found");
  }
  const rmRoles = await serviceApi.expectOk<RoleRepresentation[]>(`/clients/${rmClient.id}/roles`);
  const rmProbeRole = rmRoles.find((r) => r.name === "view-users") ?? rmRoles[0];
  if (!rmProbeRole) {
    throw new Error("No realm-management roles found");
  }

  const realmRoles = await serviceApi.expectOk<RoleRepresentation[]>("/roles");
  const findRealmRole = (roleName: string, kind: string): RoleRepresentation => {
    const role = realmRoles.find((r) => r.name === roleName);
    if (!role) {
      throw new Error(`${kind} role ${roleName} not found in realm ${config.realm}`);
    }
    return role;
  };
  const forbiddenRealmRoles = config.forbiddenRealmRoleNames.map((roleName) =>
    findRealmRole(roleName, "Forbidden realm"),
  );
  const forbiddenCompositeRoles = config.forbiddenCompositeRoleNames.map((roleName) =>
    findRealmRole(roleName, "Forbidden composite"),
  );
  const benignCompositeRoles = config.benignCompositeRoleNames.map((roleName) =>
    findRealmRole(roleName, "Benign composite"),
  );

  const groups = await serviceApi.expectOk<GroupRepresentation[]>(
    `/groups?search=${encodeURIComponent(config.testGroupName)}`,
  );
  const testGroup = groups.find((g) => g.name === config.testGroupName);
  if (!testGroup) {
    throw new Error(`Test group ${config.testGroupName} not found`);
  }

  const allUsers = await serviceApi.expectOk<UserRepresentation[]>("/users?max=1000");
  const findUser = (username: string): UserRepresentation => {
    const user = allUsers.find((u) => u.username === username);
    if (!user) {
      throw new Error(`User ${username} not found in realm ${config.realm}`);
    }
    return user;
  };

  const probes: ProbeResult[] = [];
  const record = (name: string, expectedStatus: number, actualStatus: number) => {
    probes.push({
      name,
      expectedStatus,
      actualStatus,
      passed: actualStatus === expectedStatus,
    });
  };

  record(
    "deny-modify-client",
    403,
    (
      await serviceApi.request(`/clients/${serviceClient.id}`, {
        method: "PUT",
        body: JSON.stringify({ clientId: config.clientId, description: "probe-deny" }),
      })
    ).status,
  );
  record(
    "deny-create-client",
    403,
    (
      await serviceApi.request("/clients", {
        method: "POST",
        body: JSON.stringify({ clientId: "probe-unauthorized-client" }),
      })
    ).status,
  );

  record(
    "deny-modify-realm",
    403,
    (
      await serviceApi.request("", {
        method: "PUT",
        body: JSON.stringify({ registrationAllowed: true }),
      })
    ).status,
  );

  record(
    "deny-create-idp",
    403,
    (
      await serviceApi.request("/identity-provider/instances", {
        method: "POST",
        body: JSON.stringify({ alias: "probe-idp", providerId: "oidc" }),
      })
    ).status,
  );

  for (const protectedUsername of config.protectedUsernames) {
    const protectedUser = findUser(protectedUsername);
    record(
      `deny-protected-get-user:${protectedUsername}`,
      403,
      (await serviceApi.request(`/users/${protectedUser.id}`)).status,
    );
    record(
      `deny-protected-disable:${protectedUsername}`,
      403,
      (
        await serviceApi.request(`/users/${protectedUser.id}`, {
          method: "PUT",
          body: JSON.stringify({ enabled: false }),
        })
      ).status,
    );
    record(
      `deny-protected-logout:${protectedUsername}`,
      403,
      (await serviceApi.request(`/users/${protectedUser.id}/logout`, { method: "POST" })).status,
    );
    record(
      `deny-protected-group:${protectedUsername}`,
      403,
      (
        await serviceApi.request(`/users/${protectedUser.id}/groups/${testGroup.id}`, {
          method: "PUT",
        })
      ).status,
    );
    record(
      `deny-protected-exec-actions:${protectedUsername}`,
      403,
      (
        await serviceApi.request(`/users/${protectedUser.id}/execute-actions-email`, {
          method: "PUT",
          body: JSON.stringify(["UPDATE_PASSWORD"]),
        })
      ).status,
    );
    record(
      `deny-protected-reset-password:${protectedUsername}`,
      403,
      (
        await serviceApi.request(`/users/${protectedUser.id}/reset-password`, {
          method: "PUT",
          body: JSON.stringify({ type: "password", value: "test-probe-denied", temporary: true }),
        })
      ).status,
    );
  }

  record(
    "deny-assign-realm-management-role",
    403,
    (
      await serviceApi.request(`/groups/${testGroup.id}/role-mappings/clients/${rmClient.id}`, {
        method: "POST",
        body: JSON.stringify([rmProbeRole]),
      })
    ).status,
  );

  for (const forbiddenRealmRole of forbiddenRealmRoles) {
    record(
      `deny-assign-realm-admin-role:${forbiddenRealmRole.name}`,
      403,
      (
        await serviceApi.request(`/groups/${testGroup.id}/role-mappings/realm`, {
          method: "POST",
          body: JSON.stringify([forbiddenRealmRole]),
        })
      ).status,
    );
  }

  for (const forbiddenCompositeRole of forbiddenCompositeRoles) {
    record(
      `deny-assign-forbidden-composite-role:${forbiddenCompositeRole.name}`,
      403,
      (
        await serviceApi.request(`/groups/${testGroup.id}/role-mappings/realm`, {
          method: "POST",
          body: JSON.stringify([forbiddenCompositeRole]),
        })
      ).status,
    );
  }

  for (const benignCompositeRole of benignCompositeRoles) {
    const assignRes = await serviceApi.request(`/groups/${testGroup.id}/role-mappings/realm`, {
      method: "POST",
      body: JSON.stringify([benignCompositeRole]),
    });
    record(`allow-assign-benign-composite-role:${benignCompositeRole.name}`, 204, assignRes.status);
    if (assignRes.status === 204) {
      await serviceApi.request(`/groups/${testGroup.id}/role-mappings/realm`, {
        method: "DELETE",
        body: JSON.stringify([benignCompositeRole]),
      });
    }
  }

  // Opt-in observation only: Keycloak 26.8.2 falls back to Users:manage when no realm-wide reset-password permission exists.
  let unprotectedResetPasswordStatus: number | null = null;
  if (config.probeUnprotectedResetPassword === true) {
    const unprotectedUser = findUser(config.unprotectedUsername);
    const res = await serviceApi.request(`/users/${unprotectedUser.id}/reset-password`, {
      method: "PUT",
      body: JSON.stringify({ type: "password", value: "test-probe-password", temporary: true }),
    });
    unprotectedResetPasswordStatus = res.status;
  }

  return {
    passed: probes.every((p) => p.passed),
    probes,
    unprotectedResetPasswordStatus,
  };
}
