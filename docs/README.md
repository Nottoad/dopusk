# dopusk Documentation

Documentation map by audience: users and resource owners, administrators and operators, and contributors.

English · [Русский](ru/README.md)

---

## Users and Resource Owners

| Document | Covers |
|---|---|
| [USER.md](USER.md) | Signing in, UI language and theme, **My access** (expiry, extension, giving up access), requesting access, tracking and cancelling requests, **People**, and approving requests as a resource owner |

---

## Administrators and Operators

| Document | Covers |
|---|---|
| [ADMIN.md](ADMIN.md) | Roles and access control, initial setup wizard, registration modes, admin settings, catalog management, import, onboarding, offboarding, reconciliation and drift, rotating connector secrets, and backups |
| [ADOPTION.md](ADOPTION.md) | Infrastructure-as-code boundary (Terraform `removed` blocks) and `import` → `observe` → `enforce` rollout |
| [INSTALL.md](INSTALL.md) | Kubernetes installation, Helm chart values, PostgreSQL, Keycloak and GitLab prerequisites, secrets, email and channel notifications, connector verification (`verify:connectors`), and emergency CLI |
| [MCP.md](MCP.md) | MCP transports, delegated credentials, available tools, and audit attribution |
| [runbooks/](runbooks/README.md) | Operational incident, recovery, and security runbooks (outages, database restore, realm change, mistaken offboarding, admin role change, credential compromise, queue backlog, `enforce` catalog mistake, no admins left, missing emails) |
| [Local stand](../deploy/compose/README.md) | Docker Compose stand for local testing, test accounts, Mailpit, and clock shifts; single-host [minimal compose](../deploy/compose/minimal/README.md) and [full demo stack](../deploy/compose/full/README.md) |

---

## Contributors

| Document | Covers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Processes, trust boundaries, package layering, data model, state machines, reliability guarantees, connectors, sizing defaults, and residual risks |
| [adr/](adr/) | Architecture decision records: [ADR-0001](adr/0001-better-auth-and-pg-boss.md) (`better-auth` and `pg-boss` transactional outbox), [ADR-0002](adr/0002-keycloak-service-client.md) (Keycloak FGAP v2 service client), [ADR-0003](adr/0003-gitlab-admin-token.md) (GitLab admin token policy and scope guards), [ADR-0008](adr/0008-ssh-certificate-authority.md) (built-in SSH certificate authority), [ADR-0009](adr/0009-vpn-module.md) (VPN module: gateway agent, mTLS transport, email profile delivery, and OpenVPN/WireGuard/AmneziaWG adoption) |
| [API.md](API.md) | Canonical HTTP route table, access rules, cross-origin guard, and error envelope |
| [STACK.md](STACK.md) | Pinned runtime, database, and library versions and one-job–one-library rules |
| [TESTING.md](TESTING.md) | Canonical "Tests — minimum" policy, test levels, local check commands, and non-goals |
| [UI.md](UI.md) | Web panel color tokens, surfaces, typography, `@dopusk/ui` components, page templates, screen behaviour, and `dopusk-art` graphics |
| [apps/site/](../apps/site/README.md) | Landing page `dopusk.dev` in English and Russian: build, copy, styles from `@dopusk/ui`, and the link check |
| [apps/telemetry/](../apps/telemetry/README.md) | Usage report receiver, retention, local tests, and deployment |
| [WRITING.md](WRITING.md) | Interface copy principles, templates, system reason catalog, and RU → EN term table |
| [design/logo/](design/logo/README.md) | Brand wordmark, sign SVGs, app icons, and PNG exports |
| [screens/](screens/) | Reference web panel screenshots used in documentation |

Repository contributor workflow and agent rules live at the root in [CONTRIBUTING.md](../CONTRIBUTING.md) and [AGENTS.md](../AGENTS.md).
