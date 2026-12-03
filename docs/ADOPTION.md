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
2. **Import memberships** for each imported entitlement, which switches `reconcileMode` from `off` to `observe`. Active grants are created with origin `import` (using `No expiry` when the class or item is perpetual, otherwise the configured default duration). Import uses existing person links even when the snapshot has no email. For unlinked accounts with an email, it matches an existing person or creates an active `person` record and links the account. Members matched to a disabled person in `dopusk` are skipped and remain as `extra` drift. The **Unlinked accounts** list includes accounts disabled in the source system, unlinked accounts without an email, and members whose level falls outside the catalog item's allowed range.

3. **Prepare the catalog:** assign resource owners, verify duration and approval settings, and open selected items for requests (**Open for requests** in **Catalog management**).

For PostgreSQL personal targets, an existing person link takes the place of email matching. See [Initial population by import](ADMIN.md#initial-population-by-import) for the PostgreSQL scope and how to establish a link.

For GitLab, use `connection.scope.groupTrees` to discover a group and its subgroups in each snapshot. GitLab inherits group access into subgroups and projects. Import a group for the shared access and select individual subgroups or projects where direct membership needs to be managed. Set `connection.scope.treeProjects: true` if you need to discover all projects in the tree.

For GitHub, the import API accepts organization and team objects from the configured snapshot scope. Use `connection.import.excludeTeams` to skip specified teams and `connection.import.excludeAccounts` to skip specified members. Team memberships retain their observed `member` or `maintainer` level when allowed by the catalog item. Pending invitations are out of the membership import.

For GitHub Enterprise Cloud with organization-level SAML SSO, the GitHub App reads linked SAML identities with its **Members: read** permission. If the SAML `nameId` is an email address, the snapshot can link the GitHub account to a person with a unique matching email. [GitHub's documentation on external identities](https://docs.github.com/en/enterprise-cloud@latest/organizations/managing-membership-in-your-organization/exporting-member-information-for-your-organization)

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
