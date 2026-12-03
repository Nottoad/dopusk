# Adopting dopusk

This guide covers moving existing identity-provider groups and access memberships into `dopusk` without disrupting live access. For installation and secret wiring, see [INSTALL.md](INSTALL.md); for day-to-day catalog, import, and drift operations, see [ADMIN.md](ADMIN.md).

---

## 1. Boundary with Infrastructure-as-Code

`dopusk` is the source of truth for IdP groups, group role mappings, and memberships. Infrastructure-as-code (such as Terraform) keeps only realm-level configuration and OIDC/SAML client definitions.

If Terraform previously managed IdP groups or group memberships, **do not** delete those resource blocks directly from Terraform configuration — removing them normally instructs Terraform to destroy the live groups and memberships. Detach them from Terraform state with `removed` blocks instead:

```hcl
removed {
  from = keycloak_group.example_group

  lifecycle {
    destroy = false
  }
}

removed {
  from = keycloak_group_memberships.example_members

  lifecycle {
    destroy = false
  }
}
```

Apply the Terraform change to drop the resources from state while leaving the groups and memberships intact in Keycloak, then remove the `removed` blocks once applied across all environments.

---

## 2. Rollout Flow: Import -> Observe -> Enforce

Roll out reconciliation gradually across four steps:

### Step 1: Start in `observe`

Keep `systems[].reconcileCeiling: observe` (the default) in configuration and leave `DOPUSK_RECONCILE_CEILING` unset (or set to `observe`). Verify each connector in **Systems** (**Test connection**) and confirm the initial snapshot succeeds.

### Step 2: Import Existing Groups and Memberships

Open **Import groups and memberships** (`/admin/import`):

1. **Import groups** from the latest snapshot. Imported entitlements start as drafts (`isRequestable: false`, `reconcileMode: off`) without modifying target systems. Groups carrying forbidden roles are excluded automatically.
2. **Import memberships** for each imported entitlement, which switches `reconcileMode` from `off` to `observe`. Active grants are created with origin `import` (using `No expiry` when the class or item is perpetual, otherwise the configured default duration). Active external accounts with an email match existing people or automatically create an active `person` record and link the account; members matched to an already `disabled` `person` in `dopusk` are skipped without linking or creating a grant (remaining as `extra` drift). Accounts that are `disabled` in the source system, lack an email, or hold a different GitLab access level than the catalog item are listed under **Unlinked accounts** for manual review.

3. **Prepare the catalog:** assign resource owners, verify duration and approval settings, and open selected items for requests (**Open for requests** in **Catalog management**).

For PostgreSQL personal targets, an existing person link takes the place of email matching. See [Initial population by import](ADMIN.md#initial-population-by-import) for the PostgreSQL scope and how to establish a link.

For GitLab, use `connection.scope.groupTrees` to discover a group and its subgroups in each snapshot. GitLab inherits group access into subgroups and projects. Import a group for the shared access and select individual subgroups or projects where direct membership needs to be managed. Set `connection.scope.treeProjects: true` if you need to discover all projects in the tree.

### Step 3: Observe Drift

Let scheduled snapshot refreshes and reconciliation runs collect drift in `observe` mode, then resolve every open item on **Reconciliation** (`/drift`):

- **`extra` drift** (membership exists externally without an active grant): **Accept** to create an `import` grant (link unlinked accounts by matching email first), or **Enforce** / remove manually if the access should not exist.
- **`missing` drift** (active grant exists without matching external membership, or with a different GitLab access level): **Grant again** to re-provision the expected access, or revoke the grant from the person or entitlement page if it is no longer needed.

For GitLab, a database uniqueness constraint (`entitlement_object_uq` on `(system_id, external_ref->>'object')`) permits only one catalog entitlement per `group:<path>` or `project:<path>`, each with one fixed `level` (**one object — one level**). Keep `reconcileCeiling: observe` on GitLab (or narrow `connection.scope`) if managed groups contain members at other access levels that must not be overwritten or downgraded under `enforce`.

Migration 010 carries saved GitLab membership levels forward with the catalog references. Reconciliation, drift acceptance, and member imports can use those levels before the next snapshot refresh.

### Step 4: Enable `enforce` Selectively

Switch entitlements from `observe` to `enforce` (and raise `systems[].reconcileCeiling` to `enforce`) only after all open drift on those items is resolved. Start with low-impact entitlements before enabling `enforce` on sensitive access.

> [!WARNING]
> `enforce` mode has no safety brake, threshold limit, or delayed execution: on every reconciliation run, `worker` automatically removes all `extra` memberships and re-grants all `missing` memberships for entitlements whose effective mode is `enforce`.

To halt automatic enforcement across all systems immediately without editing individual catalog items or system settings, set `DOPUSK_RECONCILE_CEILING=observe` (or `off`) and restart `worker`.

## 3. Hand Over Kubernetes User Bindings

[Русская версия](ru/ADOPTION.md)

Keep the dopusk ServiceAccount, its RBAC, and the admission policy in Git. Hand over direct `User` subjects in RoleBindings for namespaces in `connection.scope.namespaces` and ClusterRoles in `connection.levels`. Group and ServiceAccount subjects, ClusterRoleBindings, and bindings to namespace Roles or ClusterRoles outside the configured ladder stay with their current owner.

1. Refresh the Kubernetes snapshot and confirm the Kubernetes usernames are linked to the intended people in dopusk. Import the namespaces in the catalog wizard. New drafts allow only their selected level. To transfer users at several levels, set a maximum level on the catalog item before applying the membership import. Review the unlinked accounts and memberships outside the allowed levels before changing any existing bindings.
2. Wait for the worker to create the dopusk RoleBindings. Use `kubectl -n team-a get rolebindings -l app.kubernetes.io/managed-by=dopusk -o yaml` to check the namespace, `User` subject, and `ClusterRole` reference for each grant you are transferring. Keep the existing binding until the corresponding dopusk binding is present at the same level.
3. If GitOps manages an existing binding, coordinate the removal in Git. Keep the binding in place until the replacement is verified, then remove the transferred subjects from the manifest and sync. Preserve any other subjects on a shared binding. For a manually managed binding, remove just the transferred subjects or delete the binding if every subject was transferred.
4. Refresh the snapshot and check **Reconciliation** in `observe` mode. Later revocations remove the dopusk RoleBinding. If `unmanaged_access` is reported, review the remaining direct bindings and remove any that should no longer grant access. Review Group and ClusterRoleBinding access separately because it can still grant permissions independently.
