# dopusk Tech Stack

Versions verified against npm on 01–17 Nov 2026 and 27 Nov 2026 (existence, peer dependencies, release age). Rules:

- Exact pins in the root `workspaces.catalog`, no `^` or `~`.
- Minimum package age of 7 days at selection time.
- Add a new library only when the task cannot be solved with an existing choice (§2).

---

## 1. Pinned Versions

| Layer | Pin | Notes |
|---|---|---|
| Bun | **1.4.4** (`.tool-versions`, `packageManager`, base image `oven/bun:1.4.4-debian`) | Native runtime, no `bun build --compile`; isolated linker; `--env-file` in scripts |
| Container image | `linux/amd64` and `linux/arm64`: base image pinned by multi-arch index digest; built via buildx + QEMU (`docker/setup-qemu-action`) | PRs build `arm64` without publishing (`build-arm64` in `image.yml`); layer checks, Trivy, and runtime smoke run on `amd64` |
| Node | **24.22.3** (`.tool-versions`, CI) | Used by tools with `engines` requirements: Vitest 5, msw, commitlint, kysely-ctl, Playwright |
| TypeScript | **7.0.2** (`tsgo`) | Work around tsgo search-schema inference regression in TanStack Router (`router#7709`) with explicit types |
| Elysia / Eden | **1.4.30** / **1.4.9** | HTTP API and typed client |
| Schemas | zod **4.6.7** | DTOs in `packages/contract` |
| better-auth | **1.7.26** | OIDC (`genericOAuth`) and `admin` plugin; review security changelogs on updates |
| PostgreSQL | **18.6** | `testcontainers` in tests |
| Keycloak | **26.8.2** | Test fixture matches target installation version; image pinned by digest |
| Kysely / kysely-ctl | **0.29.7** / **0.22.0** | `pg` **8.23.1** (shared with `pg-boss`); generated table types via `kysely-codegen` **0.20.0** |
| pg-boss | **12.38.0** | Queues, retries, schedules; enqueued inside Kysely transactions (`send(..., { db })`) |
| Elysia plugins | `@elysiajs/openapi` **1.4.17**, `@elysiajs/static` **1.4.12** | OpenAPI from zod schemas (`mapJsonSchema` → `z.toJSONSchema`); SPA serving |
| Configuration | yaml **2.9.1** | Config file parsing; validated with zod |
| LogTape / OpenTelemetry | **2.4.2** / api **1.10.0**, sdk-node **0.300.0**, exporter-prometheus **0.300.0**, exporter-trace-otlp-http **0.300.0** | Prometheus-format metrics exported through OTel |
| Prometheus / Grafana | `prom/prometheus:v3.16.0` / `grafana/grafana:13.2.7` | Rule checks (`promtool`), local stand (`observability`), `deploy/compose/full` |
| Mail catcher | `axllent/mailpit:v1.24.1` | Local stand and `deploy/compose/full` (pinned by digest) for Keycloak and dopusk emails |
| Frontend | React **19.3.1**, Vite **8.3.5**, `@vitejs/plugin-react` **6.1.2**, TanStack Router **1.170.46** / Query **5.105.0** / Form **1.33.5** / Table **9.3.1**, `@tanstack/router-plugin` **1.168.48**, `@base-ui/react` **1.9.0**, Tailwind **4.3.3** + `@tailwindcss/vite` **4.3.3** | SPA (no SSR); zero-dependency `@dopusk/i18n` for RU/EN; native `Intl` for dates and numbers; the landing page `apps/site` is static HTML built by the same Vite and Tailwind, without React or client script |
| Email | nodemailer **10.6.1** | SMTP delivery for participant emails; `packages/notify` / `worker` only |
| Testing | `bun test` + `@types/bun` **1.4.4**; `testcontainers` and `@testcontainers/postgresql` **12.2.2**; Vitest **5.0.5** + happy-dom **21.0.4** + `@testing-library/react` **16.3.3** + `@testing-library/dom` **10.4.2** + `msw` **3.0.3**; Playwright **1.64.1** | Test scope per [docs/TESTING.md](TESTING.md) ("Tests — minimum") |
| Linting and commits | Biome **2.6.4**, lefthook **2.2.2**, commitlint **21.2.4** | Conventional Commits + DCO `Signed-off-by` |

---

## 2. One Job — One Library

| Job | Chosen library | Do not add |
|---|---|---|
| HTTP API and client types | Elysia + Eden Treaty | Express, Fastify, tRPC, axios |
| Sign-in and sessions | better-auth (OIDC, admin) | Custom auth |
| DB queries and migrations | Kysely + kysely-ctl | Prisma, Drizzle, TypeORM |
| Queue and scheduling | pg-boss + outbox | BullMQ, Redis, Temporal, node-cron |
| Logs, traces, metrics | LogTape + OpenTelemetry | pino, prom-client |
| Forms and tables | TanStack Form / Table | react-hook-form, AG Grid |
| UI primitives | Base UI + Tailwind CSS | MUI, Chakra |
| SMTP email | nodemailer | emailjs, `@upyo/smtp`, custom SMTP clients, HTTP mail APIs |

`dopusk` does not use NATS, Valkey, S3, AI agents, or MCP in MVP (an MCP server is planned for later).
