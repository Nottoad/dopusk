# Contributing to dopusk

Thank you for your interest in contributing to dopusk.

Before writing code, read [AGENTS.md](AGENTS.md) for architecture boundaries, stack rules, coding conventions and testing expectations. Participation in this repository is governed by our [Code of Conduct](CODE_OF_CONDUCT.md).

Do **not** open a public issue or pull request for security vulnerabilities; report them privately as described in [SECURITY.md](SECURITY.md).

## Before you start

- **Your branches.** Create branches in your fork. They are yours: nobody else can push to them unless you leave "Allow edits by maintainers" ticked on your pull request. Open pull requests from them against `main`.
- **Repository branches.** Only the repository owner and automation acting on the owner's behalf can write to upstream branches. The maintainer reviews and merges every change into `main`; direct pushes to `main` are not accepted. Do not target release, integration, or task branches with a pull request: such a pull request is closed or retargeted to `main`.
- **Open an issue first for larger changes:** Before starting work on a new feature, architectural change or multi-step refactor, open an issue to align on scope and approach. Small bug fixes and documentation fixes can go straight to a pull request.
- **Where to discuss:** Bugs, feature requests and questions go to [GitHub Issues](https://github.com/Nottoad/dopusk/issues) with the matching template (bug, feature request or question); blank issues are disabled. A larger change is agreed in its issue, a change under review is discussed in its pull request.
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
git remote add upstream https://github.com/Nottoad/dopusk.git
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
- Use `git commit -S -s` to sign the commit and add the `Signed-off-by` trailer. Commits must be signed: register your signing key (GPG, SSH or S/MIME) with GitHub so that the commit shows as **Verified**.
- Local `commit-msg` hooks (`lefthook` + `commitlint`, installed by `bun install`) validate both Conventional Commits and `Signed-off-by`.
- CI verifies DCO sign-off on every non-merge commit in a pull request (automated `dependabot[bot]` updates are exempt).

## Fork and pull request workflow

1. Fork `Nottoad/dopusk` on GitHub and create a branch from `main` using `<type>/<issue>-<slug>`, for example `feat/12-config` or `fix/42-expiry-check`.
2. Keep each pull request focused on a single issue and include `Closes #N` in the PR description.
3. Run the local checks listed above and confirm `git status` has no unintended edits.
4. Open a pull request against `main` using the pull request template.
5. If you are new to the project, a maintainer must approve the GitHub Actions run for your fork before CI starts. Keep your branch up to date with `main` (the **Update branch** button of the pull request, or `git fetch upstream && git merge upstream/main`): the required checks must pass on a branch that is not behind. Address feedback with new commits in your fork.
6. The maintainer reviews your change. One approving review from the code owner (the repository owner) is required and must cover your last push: a new push dismisses it. The maintainer merges after the required checks pass.

### Required checks

A pull request merges only after these four checks pass on its latest commit:

| Check | What it runs |
|---|---|
| **Check, typecheck, and test** | Lint and layer boundaries (`bun run check`), `bun run neutral:check`, `bun run typecheck`, the schema dump check, backend tests and web tests |
| **Verify DCO sign-off** | A `Signed-off-by` trailer on every non-merge commit of the pull request |
| **Lint and validate Helm chart** | `helm lint` and schema validation (`kubeconform`) of the chart and of `deploy/examples/`, the Prometheus alert rules, and the minimal Compose deployment |
| **Build, scan, and verify image** | The image built from the pull request: a vulnerability scan that fails on high or critical findings with a fix, no test code or development packages inside, and `migrate`, `api` and `worker` running as non-root on a read-only filesystem |

The E2E smoke scenarios, the arm64 image build and the site build run on every pull request as well.

## AI-assisted contributions

AI tools may be used to assist with research, coding, tests or documentation, subject to the following rules:

- You must read, understand, test and take full responsibility for every line in your pull request.
- Do not submit unreviewed generated code or changes outside the scope of the issue.
- The human contributor who authors the commits and opens the pull request signs the DCO (`git commit -s`); AI tools must not be listed as DCO signers or co-authors.

## License

By contributing to dopusk, you agree that your contributions will be licensed under the [Apache License 2.0](LICENSE), in accordance with the [Developer Certificate of Origin](https://developercertificate.org/).
