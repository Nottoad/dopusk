# dopusk minimal deployment

Docker Compose project for one host: PostgreSQL 18, a one-shot `migrate`, `api` and `worker`, all from one image. Addresses and secrets come from a single `.env` file; the configuration file of dopusk and the database init script are defined inside [`compose.yaml`](compose.yaml). The processes and their secrets are the ones of the Helm chart ([docs/INSTALL.md](../../../docs/INSTALL.md)); for Kubernetes use the chart.

## Prerequisites

- Docker with Compose v2.23.1 or newer (the project uses inline `configs.content`).
- **Keycloak 26.8.2 or newer**: the realm, the sign-in client and the service client of the connector, see [docs/INSTALL.md, step 2](../../../docs/INSTALL.md#2-keycloak-realm). You need the address of Keycloak, the realm, the two client IDs and their secrets.
- **GitLab**: a dedicated administrator account and its token, see [docs/INSTALL.md, step 3](../../../docs/INSTALL.md#3-gitlab-token).
- **A reverse proxy on the same host** that terminates TLS and forwards to the port of `api` (see [TLS](#tls)).

## Start

1. Copy `.env.example` to `.env`, run `chmod 600 .env` and replace every placeholder. Generate the secrets with the `openssl rand` commands named there. Keep `.env` out of git.
2. Validate: `docker compose config -q` exits with `0` when every variable is set; a missing or empty one fails it with its name.
3. Start: `docker compose up -d`. Compose pulls the images, starts PostgreSQL, runs `migrate` (schema, queues, the first administrator) and starts `api` and `worker` once `migrate` has exited with `0`.

`migrate`, `api` and `worker` run with a read-only root filesystem, a `tmpfs` at `/tmp`, no Linux capabilities and `no-new-privileges`, like the pods of the chart.

Run the commands in this directory. `DOPUSK_HTTP_PORT` in `.env` sets the host port of the panel (default `3000`).

The two database passwords are applied on the first start only. Changing one in `.env` later does not change the role in PostgreSQL and the services using it cannot connect: change the role password in PostgreSQL as well, or recreate the database volume with `docker compose down -v` and restore a backup.

## Check

- `docker compose ps`: `postgres`, `api` and `worker` are `healthy`, `migrate` has exited with `0`. `docker compose logs migrate` shows a failed migration.
- `curl -fsS http://127.0.0.1:3000/readyz` returns `200`.
- In the panel, "Check connection" of Keycloak and of GitLab is green and a snapshot arrives.

## First sign-in

1. Open `DOPUSK_APP_URL` and sign in through Keycloak as the user whose verified email equals `DOPUSK_BOOTSTRAP_ADMIN`: while the system has no administrator, this user receives the `admin` role.
2. Continue with [docs/INSTALL.md, step 8](../../../docs/INSTALL.md#8-first-sign-in): the second administrator, the deny permission of the service client and the sign-in mode.

The emergency commands run with `docker compose exec api dopusk admin <command>` ([docs/INSTALL.md](../../../docs/INSTALL.md#emergency-commands)).

## TLS

TLS is terminated in front of dopusk. `api` serves plain HTTP on `127.0.0.1:3000` of the host and nothing else is published: the reverse proxy on the host holds the certificate and forwards `DOPUSK_APP_URL` to that port. `DOPUSK_APP_URL` is the public `https://` address; links in notifications and the redirect URI of the sign-in client (`{DOPUSK_APP_URL}/api/auth/callback/keycloak`) are built from it. Do not publish the port of `api` on other interfaces.

## Upgrade

1. Take a backup ([Backup](#backup)).
2. Set the new `DOPUSK_VERSION` in `.env`.
3. `docker compose up -d`: `api` and `worker` are stopped and recreated on the new image, and `migrate` runs on it before they start; the panel is down until then. `migrate` validates the configuration (including `systems[].connection`) before running migrations, so a refused configuration leaves the database untouched. If `migrate` fails, they stay stopped (`created` in `docker compose ps`, the reason in `docker compose logs migrate`; `worker` also refuses to start and exits on a schema older than its migrations, and its `/healthz` returns `503` if the queue stops while running).
4. To roll back, set the previous `DOPUSK_VERSION` in `.env` and run `docker compose up -d` again. If the failed migration changed the schema or data written by the new version must be undone, restore the pre-upgrade backup first by following [database-restore.md](../../../docs/runbooks/database-restore.md).

## Backup

The database lives in the volume `postgres_data`; `docker compose down -v` deletes it. Backups are on the side of the installation, daily with one tested restore ([runbooks](../../../docs/runbooks/README.md#requirements)):

```sh
docker compose exec -T postgres pg_dump -U dopusk -Fc dopusk > "dopusk-$(date +%F).dump"
```

Restore by following [database-restore.md](../../../docs/runbooks/database-restore.md): `docker compose stop api worker` stands in for `worker.replicas: 0`, then restore the dump with `pg_restore`, inspect the unfinished jobs and the grants past their expiry, and `docker compose up -d`. If a system reconciles in `enforce`, add `reconcileCeiling: observe` to the configuration for that first start.

## Configuration

The configuration file of dopusk is the `content` of `dopusk-config` in `compose.yaml`; the keys are in the [settings reference](../../../docs/INSTALL.md#settings-reference). By default no notification channel is configured and every system reconciles in `observe`; add `notify`, `secretExpiresAt`, `forbiddenRoles` or the GitLab `scope` there.
