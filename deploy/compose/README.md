# dopusk local stand

For a deployment on one host see [`minimal/`](minimal/README.md); to try dopusk with everything included on one host, see [`full/`](full/README.md) (a demo, not for production). This stand is for development only.

Docker Compose stand for local development, manual acceptance checks, and E2E runs:

- **PostgreSQL 18** (`postgres`) — schema owner `dopusk` and application role `dopusk_app`
- **Keycloak 26.8.2** (`keycloak`) — imported `dopusk-test` realm from `deploy/compose/keycloak/realm-fixture.json` with FGAP v2 permissions
- **Mailpit** (`mailpit`) — local SMTP catcher (`mailpit:1025`) for Keycloak emails and the participant emails of dopusk
- **GitLab stub** (`gitlab-stub`) — in-memory GitLab REST v4 stub (`packages/connector-gitlab/testing/server.ts`)
- **dopusk (`app` profile)** — `migrate` (`dopusk migrate`), `api` (`dopusk api`), and `worker` (`dopusk worker`) built from `Dockerfile` (`dopusk:stand`)
- **Observability (`observability` profile)** — `prometheus` (scraping `/metrics` and loading `deploy/rules/dopusk.rules.yaml`) and `grafana` (provisioned with `deploy/dashboards/dopusk.json`)

All credentials in this stand are for local development only.

GitLab stub: `http://localhost:8089` (inside compose network: `http://gitlab-stub:8089`), token `stand-gitlab-stub-token`.

## Commands

Run from the repository root:

```sh
bun run stand:up           # build dopusk:stand, start postgres/keycloak/mailpit + app profile, configure Keycloak FGAP v2; prints URLs and test accounts
bun run stand:seed         # sample catalog, system owners and sign-up for @example.com (idempotent); needed before alice, bob and carol can sign in
bun run stand:down         # stop containers (keeps named volumes)
bun run stand:reset        # wipe named volumes and re-create the stand from the initial fixture
bun run stand:clock +30d   # shift stand clock on the shared volume without restarting api
bun run stand:clock reset  # restore stand clock offset to 0
bun run stand:verify       # verify /readyz, zero connector secrets in api, Keycloak login + email, dopusk email, and clock shift
```

To also start Prometheus and Grafana (after `bun run stand:up`, or alongside `--profile app`):

```sh
docker compose -f deploy/compose/docker-compose.dev.yml -p dopusk-stand --profile app --profile observability up -d
```

Stop both profiles with:

```sh
docker compose -f deploy/compose/docker-compose.dev.yml -p dopusk-stand --profile app --profile observability down --remove-orphans
```

## URLs

| Service | Default URL | Port override env |
|---|---|---|
| dopusk API & web | `http://localhost:3000` | `DOPUSK_STAND_API_PORT` |
| dopusk API `/metrics` | `http://localhost:9464/metrics` | `DOPUSK_STAND_API_METRICS_PORT` |
| Readiness probe | `http://localhost:3000/readyz` | `DOPUSK_STAND_API_PORT` |
| Prometheus | `http://localhost:9090` | `DOPUSK_STAND_PROMETHEUS_PORT` |
| Grafana (`dopusk Operations`) | `http://localhost:3002` | `DOPUSK_STAND_GRAFANA_PORT` |
| Keycloak (`dopusk-test` realm) | `http://localhost:8080/realms/dopusk-test` | `DOPUSK_STAND_KC_PORT` |
| Mailpit web UI | `http://localhost:8025` | `DOPUSK_STAND_MAILPIT_PORT` |
| Mailpit SMTP | `localhost:1025` | `DOPUSK_STAND_SMTP_PORT` |
| GitLab stub | `http://localhost:8089` | `DOPUSK_STAND_GITLAB_PORT` |
| PostgreSQL | `postgres://dopusk:dopusk-stand-owner-password@localhost:5432/dopusk` | `DOPUSK_STAND_PG_PORT` |

Every port is published on `127.0.0.1` only: the stand carries public demo credentials, so it is not reachable from other machines. The `DOPUSK_STAND_*_PORT` variables change the port number, not the address.

`DOPUSK_STAND_API_PORT` also sets `DOPUSK_APP_BASE_URL` of the API and worker, and `stand:up` adds the port to the redirect URIs and web origins of the `dopusk-web` Keycloak client, so sign-in and `stand:seed` work on a non-default API port. The stand owns the client's `localhost` and `127.0.0.1` entries: each `stand:up` leaves the fixture port `3000` and the current port and drops those of a port used before; other entries stay.

Inside GitHub Codespaces (`CODESPACE_NAME` and `GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN` are set) the browser reaches these ports at `https://<codespace>-<port>.<domain>` instead of `localhost`. `stand:up` then hands those addresses to Compose as `DOPUSK_STAND_APP_URL` (`DOPUSK_APP_BASE_URL` of the API and worker) and `DOPUSK_STAND_KC_URL` (`KC_HOSTNAME`), allows the `dopusk-web` client to redirect to the exact sign-in callback at the panel address (no wildcard path, unlike `localhost`) with the panel origin as a web origin, replacing whatever an earlier run left on the forwarding domain like the loopback entries, and prints the addresses; `stand:seed` and `stand:verify` reach the same ports on loopback. See [Try it in GitHub Codespaces](../../docs/INSTALL.md#try-it-in-github-codespaces).

Additional stand variables:

| Variable | Default | Description |
|---|---|---|
| `DOPUSK_STAND_IMAGE` | `dopusk:stand` | Docker image tag built and used by `stand:up` |
| `DOPUSK_STAND_PROJECT` | `COMPOSE_PROJECT_NAME` or `dopusk-stand` | Docker Compose project name |
| `DOPUSK_STAND_SKIP_BUILD` | unset | Set to `1` to skip rebuilding the `dopusk:stand` image during `stand:up` |

## Signing in from a browser

Open `http://localhost:3000` (or your `DOPUSK_STAND_API_PORT`) in any browser and sign in as `dopusk-admin`; no hosts-file edits or browser flags are needed.

Signing out of dopusk keeps the Keycloak session, so the next sign-in in the same window returns the same person without asking for a password. Private windows of one browser profile usually share cookies, so use a different browser or profile per account, or end the Keycloak session between accounts at `http://localhost:8080/realms/dopusk-test/protocol/openid-connect/logout` (confirm the sign-out; your `DOPUSK_STAND_KC_PORT` replaces `8080`).

Keycloak runs with `KC_HOSTNAME=http://localhost:${DOPUSK_STAND_KC_PORT}`, so the issuer and the sign-in redirect use the published Keycloak port, which the browser can reach. `KC_HOSTNAME_BACKCHANNEL_DYNAMIC=true` keeps token, JWKS and admin endpoints resolved from the request host: `api` and `worker` still reach Keycloak at `http://keycloak:8080` inside the compose network, and `api` discovers the realm there (`DOPUSK_AUTH_ISSUER`) while verifying ID tokens against the browser-facing issuer Keycloak reports.

A stand created before this change picks it up on the next `bun run stand:up`, which recreates the `keycloak` container; the realm in the `keycloak_data` volume is untouched.

## Test accounts (local stand only)

All fixture users in the `dopusk-test` realm share the local stand password `test-user-password`:

| Username | Email | Notes |
|---|---|---|
| `dopusk-admin` | `admin@example.com` | Protected user; configured as `DOPUSK_BOOTSTRAP_ADMIN` |
| `break-glass` | `break-glass@example.org` | Protected break-glass account |
| `alice` | `alice@example.com` | Member of `/dev-team` |
| `bob` | `bob@example.com` | Member of `/ops-team` |
| `carol` | `carol@example.com` | Member of `/qa-team` |

Keycloak bootstrap admin (realm `master` console): username `admin`, password `test-bootstrap-admin-password`. The group memberships a grant creates are visible at `http://localhost:8080/admin/master/console/#/dopusk-test/groups` (your `DOPUSK_STAND_KC_PORT` replaces `8080`).

The path from a clone to the first granted access (`carol` requests Dev Team, `alice` approves) is the "Try it" scenario in the [root README](../../README.md#try-it-carol-gets-access-to-dev-team).

## Checking mail

Open Mailpit at `http://localhost:8025` (or query `http://localhost:8025/api/v1/messages`).
Keycloak and dopusk (`notify.email` in `config.stand.yaml`) are preconfigured to send mail to `mailpit:1025` from `noreply@example.com`; dopusk mail carries a `notification.<id>@example.com` Message-ID.
`bun run stand:verify` submits a request as `alice`, waits for the dopusk email in Mailpit and cancels the request (it runs the seed first).

## Shifting the clock

The stand runs with `DOPUSK_ENV=stand` and `DOPUSK_CLOCK_FILE=/var/lib/dopusk/clock/offset` on the shared `clock_data` volume, and `lifecycle.expiryEvery` is set to `1m`.

```sh
bun run stand:clock +1d
bun run stand:clock +30d
bun run stand:clock reset
```

The offset takes effect within 1 second without restarting `api`.
