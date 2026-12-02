# Contributing to dopusk

Thank you for your interest in contributing to dopusk.

Before writing code, read [AGENTS.md](AGENTS.md) for architecture boundaries, stack rules, coding conventions and testing expectations. Participation in this repository is governed by our [Code of Conduct](CODE_OF_CONDUCT.md).

Do **not** open a public issue or pull request for security vulnerabilities; report them privately as described in [SECURITY.md](SECURITY.md).

## Before you start

- **Maintainer-only merge:** The maintainer reviews and merges every change into `main`. Direct pushes to `main` are not accepted.
- **Open an issue first for larger changes:** Before starting work on a new feature, architectural change or multi-step refactor, open an issue to align on scope and approach. Small bug fixes and documentation fixes can go straight to a pull request.
- **Language:** Code, identifiers, comments, commits, branches, issues and pull requests are written in English.
- **No organization-specific data:** Never commit secrets, credentials, internal hostnames or real organization names, addresses or paths (`bun run neutral:check`).

## Local setup

Requirements:

- [Bun](https://bun.sh/) and [Node.js](https://nodejs.org/) matching [.tool-versions](.tool-versions)
- Docker with Compose v2 (`docker compose version`)

Clone your fork and start the local stand (PostgreSQL, Keycloak fixture realm, Mailpit, GitLab stub, `api` and `worker`):

```sh
git clone https://github.com/<your-account>/dopusk.git
cd dopusk
bun install
bun run stand:up
bun run stand:seed
```

The first `bun run stand:up` builds the container image and configures the Keycloak fixture realm. Run `bun run stand:seed` as well so sample catalog items and test accounts are loaded. See [deploy/compose/README.md](deploy/compose/README.md) and [README.md](README.md#quick-start) for ports, test accounts and reset commands (`bun run stand:down`, `bun run stand:reset`).

## Local checks

Run these checks before opening or updating a pull request:

```sh
bun run check          # Biome lint/format, layer boundaries, i18n keys, web lint
bun run neutral:check  # no secrets, personal emails or org-specific data in tracked files
bun run typecheck      # TypeScript checks across workspace packages
bun run test           # backend tests (requires Docker for testcontainers)
bun run test:web       # web unit/component tests
```

Optionally set `DOPUSK_NEUTRAL_WORDS_FILE` to a file outside the repository (one word per line) to also check for organization-specific words during `bun run neutral:check`.

Run `bun run db:schema:check` if your change affects the database schema, and `bun run e2e` when UI end-to-end flows are affected.

## Commit format and DCO

- **Conventional Commits:** Every commit message must follow [Conventional Commits](https://www.conventionalcommits.org/) (for example `feat(core): ...`, `fix(web): ...`, `docs: ...`).
- **Developer Certificate of Origin (DCO):** Every commit must carry a [DCO](https://developercertificate.org/) sign-off matching the commit author's email address:

  ```text
  Signed-off-by: Your Name <your-email@example.com>
  ```

  GitHub `users.noreply.github.com` addresses are accepted. No CLA is required.
- Use `git commit -s` to add the `Signed-off-by` trailer automatically.
- Local `commit-msg` hooks (`lefthook` + `commitlint`, installed by `bun install`) validate both Conventional Commits and `Signed-off-by`.
- CI verifies DCO sign-off on every non-merge commit in a pull request (automated `dependabot[bot]` updates are exempt).

## Fork and pull request workflow

1. Fork `Nottoad/dopusk` on GitHub and create a branch from `main` using `<type>/<issue>-<slug>`, for example `feat/12-config` or `fix/42-expiry-check`.
2. Keep each pull request focused on a single issue and include `Closes #N` in the PR description.
3. Run the local checks listed above and confirm `git status` has no unintended edits.
4. Open a pull request against `main` using the pull request template.
5. **CI approval for outside contributors:** For first-time or outside contributors opening pull requests from a fork, GitHub Actions workflows wait for maintainer approval before running. Once approved and green, the maintainer will review and merge your PR.

## AI-assisted contributions

AI tools may be used to assist with research, coding, tests or documentation, subject to the following rules:

- You must read, understand, test and take full responsibility for every line in your pull request.
- Do not submit unreviewed generated code or changes outside the scope of the issue.
- The human contributor who authors the commits and opens the pull request signs the DCO (`git commit -s`); AI tools must not be listed as DCO signers or co-authors.

## License

By contributing to dopusk, you agree that your contributions will be licensed under the [Apache License 2.0](LICENSE), in accordance with the [Developer Certificate of Origin](https://developercertificate.org/).
