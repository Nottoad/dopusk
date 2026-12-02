# A dopusk admin is assigned or removed

## Symptoms

- A user was granted the `admin` role (**Make admin** in **Users and roles**, or `dopusk admin set-role <email> admin`), or had the `admin` role removed (**Remove role**, or `dopusk admin set-role <email> user`).

Per [ADR-0002: Keycloak Service Client Permissions](../adr/0002-keycloak-service-client.md#4-fgap-v2-scope-permissions-admin-permissions-decisionstrategy-unanimous), the Keycloak service client holds `Users:manage` on unprotected realm users (which in Keycloak 26.8.2 includes disabling accounts and resetting passwords). All dopusk admin accounts and the emergency break-glass account must be listed in `dopusk-users-deny-protected` so the service client cannot read, modify, disable, end sessions for, or reset passwords on them.

## Steps

### 1. List current dopusk admins

Open **Users and roles** (filter: **Admins**) or run from an `api` pod:

```sh
kubectl -n dopusk exec deploy/dopusk-api -- dopusk admin list
```

Record the email and login of every active `admin` user.

### 2. Update `dopusk-users-deny-protected` in Keycloak

1. Open the Keycloak Admin Console for the target realm.
2. Go to **Clients** -> `admin-permissions` -> **Authorization** -> **Permissions** -> `dopusk-users-deny-protected`.
3. Verify the policy attached is `dopusk-deny-service-account` (`NEGATIVE` user policy targeting `service-account-<clientId>`) and the scopes include `view`, `manage`, `manage-group-membership`, `reset-password`, `map-roles`, `impersonate`, `delegate`.
4. Under **Resources** (specific user IDs):
   - **If an admin was assigned**: add the new admin's Keycloak user to the protected resources list.
   - **If an admin was removed**: remove that user from the protected resources list (unless it is also the emergency break-glass account or must remain protected for another reason).
   - Keep the emergency (`break-glass`) realm account in the list at all times.
5. Save the permission.

### 3. Verify (test realm only)

On a **test** realm, you can verify all FGAP v2 denials (including `GET /users/{id}`, `PUT /users/{id}`, `POST /users/{id}/logout`, `execute-actions-email`, and `reset-password` returning `403` for `protectedUsers`) using the permission probe described in [Installing dopusk](../INSTALL.md#verifying-the-connectors):

```sh
bun run verify:connectors
```

Never run mutating permission probes against the production realm; on production, verify the `dopusk-users-deny-protected` resource list in Keycloak Admin Console (or read-only inspection).

## Expected result

- `dopusk-users-deny-protected` in Keycloak contains the exact set of current dopusk `admin` users plus the emergency break-glass account.
- The service client cannot read (`GET /users/{id}`), disable, log out, modify groups, or reset passwords for any dopusk admin.
