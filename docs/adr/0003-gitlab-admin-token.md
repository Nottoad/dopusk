# ADR-0003: GitLab Admin Token Policy and Scope Guards

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

The dopusk `worker` process manages GitLab group/project memberships (`grant`, `revoke`, `listMembers`) and provisions or blocks GitLab user accounts (`ensureAccount`, `disableAccount`). Creating a user with an OIDC identity (`POST /api/v4/users`) and blocking a user (`POST /api/v4/users/:id/block`) require instance-wide GitLab administrator privileges. Unlike Keycloak 26.8.2 Fine-Grained Admin Permissions v2 (`docs/adr/0002-keycloak-service-client.md`), GitLab personal access tokens cannot restrict user creation or blocking to a subset of groups.

## Decision

1. **Dedicated administrator account:** Issue the GitLab personal access token for a dedicated administrator service account (for example, `dopusk-admin`), never a human user account.
2. **Token scopes:** Grant `api` scope, plus `admin_mode` when GitLab Admin Mode is enabled.
3. **1-year lifetime and rotation:** Set token expiry to at most **1 year**. Rotate the token before expiry or immediately upon suspected compromise. Monitor expiry via `secretExpiresAt` configuration and `check()` (`tokenExpiresAt`); `worker` emits 30-day and 7-day expiry alerts.
4. **Secret isolation:** Store the token in the installation's secret manager (for example, Vault via External Secrets) and inject it via environment variable **only** into `worker`. Never store it in PostgreSQL, never expose it to `api`, and redact it from logs, errors, and audit records.
5. **Protected accounts:** `GitLabConnector` (`disableAccount`, `grant`, and `revoke`) refuses (`permanent` `protected_account`) to modify `root`, the GitLab token's own account (resolved via `GET /user`, failing closed on errors), or any account listed in `systems[].connection.protectedAccounts`. Active dopusk administrator accounts (excluding disabled or banned administrators so offboarding can disable and revoke them), together with `root`, the GitLab token account, `systems[].connection.protectedAccounts`, and any global worker `protectedAccounts`, are skipped during reconciliation (`reconcile`) and refused by `enforceDrift`, `resolve_drift`, and `disable_account` at the `core`/`worker` layer. Add extra bots, service accounts, and emergency accounts to `systems[].connection.protectedAccounts`.
6. **Defense-in-depth scope guards:** Configure `connection.scope.groups`, `connection.scope.projects`, and `connection.scope.usernamePrefix` during initial verification against a live GitLab instance so out-of-scope membership mutations, user creations, and user blocks (when `login` is known, or before `POST /users/:id/block` after loading the user) fail before issuing any mutating HTTP request.
7. **Audit trail:** Successful `ensure_account` (including `resend_invite`) and `disable_account` executions record an append-only `audit_event` (`connector.service_account`) via `audit()` without the token value.
8. **No user deletion and no redirects:** `disableAccount` only blocks users (determined idempotently by reading `state` before calling `/block`) and never deletes them; HTTP requests use `redirect: "manual"` so credentials are never forwarded across redirects.
