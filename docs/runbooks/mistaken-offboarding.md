# Mistaken offboarding

## Symptoms

- A person was offboarded by mistake.
- On their **People** card, their status is **Offboarded** (`person.status = 'disabled'`), **Sign-in** shows **Blocked** (`auth_user.banned = true`), linked external accounts are marked **Disabled** (`external_account.disabled_at` set), pending requests were cancelled, and active grants were revoked or are `revoking`.
- There is no undo route in the web panel.

## Steps

### 1. Confirm the person's `login`

Open **People** (enable **Show offboarded**) and copy the person's **Login**, or list users from an `api` pod:

```sh
kubectl -n dopusk exec deploy/dopusk-api -- dopusk admin list
```

If any offboarding jobs are still running, wait for them to finish (`worker` prioritizes `disable_account` and `sync_grant` revocations) before reactivating so in-flight jobs do not race with manual re-enabling.

### 2. Reactivate the person in dopusk via CLI

Run `dopusk admin reactivate <login>` in an `api` pod:

```sh
kubectl -n dopusk exec deploy/dopusk-api -- dopusk admin reactivate <login>
```

This command runs in one transaction, sets `person.status` to `active` (`disabled_at = null`), unblocks `auth_user` (`banned = false`, `ban_reason = null`, `ban_expires = null`), clears `external_account.disabled_at`, and records `person.reactivated` and `cli.command` in `audit_event`.

Revoked grants require new requests. Restore external accounts separately.

### 3. Re-enable the accounts manually in target systems

1. **Keycloak**: open the target realm -> **Users** -> find `<login>` -> set **Enabled** to `ON` -> **Save**. Ask the person to test SSO sign-in (since offboarding ended their active sessions).
2. **GitLab**: open **Admin -> Overview -> Users** -> find `<login>` -> **Unblock**.
3. **Tailscale**. On the admin console's **Users** page, find the suspended
   account and choose **Restore user**. Check the person's existing devices
   and credentials. Restoration can reactivate unexpired API tokens and auth
   keys. Rotate any credentials that should stay revoked. See
   [Restoring users](https://tailscale.com/docs/features/sharing/how-to/remove-team-members#restoring-users).
4. **Headscale**. Re-enable sign-in in the identity provider if it was
   blocked, then have the person authenticate their devices again. Create
   new pre-auth keys only if needed. The existing Headscale user is retained
   and its expired pre-auth keys stay expired.

### 4. Restore required access with new requests

1. Verify the person can sign in to dopusk and appears as **Active** under **People**.
2. Submit new access requests in **Catalog** (either by the person or via **Request for someone else**) for the access items they need.
3. Have the owners/admins approve the new requests so `worker` grants the memberships cleanly with new `access_grant` records and `audit_event` entries.

## Expected result

- `dopusk admin reactivate <login>` prints `Reactivated <login> (status: disabled -> active, user unblocked: true, accounts cleared: <N>)`.
- The person can sign in to dopusk and use the restored target systems under their current access policies.
- New requests are approved and granted, and their **People** card shows **Active** status and active grants.
