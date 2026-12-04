# dopusk Testing Policy

`dopusk` aims to keep automated tests focused on what is expensive to break rather than chasing coverage thresholds. This document is the canonical testing policy and scope ("Tests — minimum").

Related docs: [ARCHITECTURE.md](ARCHITECTURE.md), [API.md](API.md), [STACK.md](STACK.md), and [AGENTS.md](../AGENTS.md).

---

## Tests — minimum

Goal — finish the MVP quickly rather than chase coverage. Test only what is expensive to break. This list is canonical: the "— test" marker appears only on criteria from it.

- **`bun test`** (PostgreSQL in testcontainers) — critical rules only:
  - who can approve: own request, privileged access, two approvals by different people;
  - durations and revocation on expiry;
  - `sync_grant`: granting, revocation, race "revoked while grant is in flight";
  - outbox: a job from a rolled-back transaction does not run, handler failure retries, idempotency key;
  - offboarding and its race with granting;
  - reconciler: extra and missing access, in-flight operations excluded, stale snapshot yields no conclusions; enforcement in `enforce` mode (extra and missing) and system ceiling `observe`;
  - roles: cannot elevate self, cannot remove the last admin, closed plugin routes;
  - sign-in registration from admin settings: unknown person rejected by default, exact email-domain match, change applies on the next sign-in, existing users unaffected;
  - initial setup state: open steps computed from data, idempotent completion with one audit event, settings revision unaffected;
  - visibility of other people's access and requests per settings;
  - audit log is append-only;
  - email delivery over SMTP against a local SMTP stub: one message with a text and an HTML part, subject and body in the recipient's language (RU and EN) with the default language as fallback, no external resources and escaped slots in the HTML;
  - emails to request participants, through the worker to the SMTP stub: every event of the recipients table reaches exactly its people; a request for oneself gives one email; people without an email or not `active` get none; a shared address gets one email while anyone there may still see the event; a repeated event creates no second email and a worker restart does not resend an email already marked sent (an SMTP transfer cut off before that mark may arrive twice with the same `Message-ID`, at-least-once — [ARCHITECTURE.md](ARCHITECTURE.md) §4);
  - `api` has no connector secrets, route permissions match [API.md](API.md).
- **Connectors.** Shared contract suite: against a fake connector; against Keycloak in testcontainers — one integration test covering group, membership, account; GitLab — against a stub. GitLab scope guards — test: on a live instance, a mistake is costly.
- **Frontend.** Vitest — only for non-trivial logic (role-based navigation in the app shell) and for the browser mocks shipped in the static demo: every GET route answers each demo persona with data that passes the contract's zod schema. No visual snapshots, no axe, no per-page test suites.
- **Telemetry receiver.** Wrangler's local Workers and D1 harness covers report validation, byte limits, rate limiting, daily upserts, persisted fields, and scheduled aggregation and retention. The suite uses Node's built-in test runner and runs without Internet access or a Cloudflare account.
- **E2E.** Three Playwright scenarios in [`apps/web/e2e/`](../apps/web/e2e/):
  1. request → approval → grant;
  2. revocation on expiry;
  3. offboarding.

  For other scenarios and heavy checks (chart install, restore from backup, dark theme and widths, page load times, notification copy, alert rules), use the stand when relevant to the change.
- **Not doing:** mutation testing, coverage thresholds (the coverage number from `bun test --coverage` is printed in the CI summary with no threshold), visual snapshots, load tests, repeated "three times in a row" runs, `kind` cluster installs in CI.
- **How to read acceptance criteria.** A criterion marked "— test" requires an automated test. Verify other criteria during review. Use the stand for checks that need manual inspection or interaction.

---

## Test rules and commands

- Tests live outside `src/` (`<pkg>/test/*.test.ts` or `<pkg>/*.test.ts`); `@dopusk/testing` is a `devDependency` imported only from tests, never from `src/`.
- A new test counts only if it fails on its own defect; an import error or a timeout is not a failure.
- Tests never hit the network: PostgreSQL and Keycloak run in testcontainers, GitLab is a stub.

Run these checks and the tests affected by your change before opening or updating a pull request. For backend tests, pass the affected files to `bun test`. For web tests, pass them to `bun run --cwd apps/web test`. A bare `bun test` also collects `apps/web`, which needs Vitest.

```sh
bun run check          # Biome, layer boundaries, i18n checks, and web token lint
bun run neutral:check  # verify no installation-specific names, addresses, or paths
bun run typecheck      # TypeScript checks across workspaces
```

CI runs the full backend suite with testcontainers, telemetry tests, web tests, and E2E on the pull request. Use these commands for local debugging as needed.

```sh
bun run test           # backend, package, and telemetry suites (Docker required for testcontainers)
bun run test:telemetry  # local Worker and D1 integration suite
bun run test:web       # Vitest suite for apps/web
bun run e2e            # three Playwright scenarios against the local stand
```

For manual review, start the stand with `bun run stand:up` only when you need to inspect or try a change. Stop it with `bun run stand:down` when done.
