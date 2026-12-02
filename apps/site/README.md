# dopusk landing page

Source of `https://dopusk.dev`: one page in English (`/`) and Russian (`/ru/`) and a `404.html` for both. [`.github/workflows/site.yml`](../../.github/workflows/site.yml) builds and checks it on every pull request, and publishes it to GitHub Pages when a release from `main` is published, when a push to `main` changes a file listed in the `paths` filter of the workflow, or on a manual run ([RELEASING.md](../../docs/RELEASING.md#the-site)).

- **No executable script, no third-party requests.** Each page is plain HTML with one stylesheet (plus a non-executable `application/ld+json` data block for search engines). Its Content Security Policy forbids executable scripts and anything from another origin. Fonts, styles and pictures come from this repository.
- **Styles from `@dopusk/ui`.** `src/site.css` imports `@dopusk/ui/styles.css`; the landing classes live in [`packages/ui/src/styles/components/site.css`](../../packages/ui/src/styles/components/site.css). The theme follows the system: the build repeats the `.dk.dark` palette of `tokens.css` under `prefers-color-scheme: dark` and fails if that block is missing.
- **Graphics** come from `@dopusk/ui/art` (`heroArt`, `featureMark`, `connectorMark`, `stateArt`), `src/icons.ts` (panel stroke icons), and `src/arch-diagram.ts` (localized responsive SVG architecture diagram), all themed with CSS tokens and zero inline `style` attributes. `heroArt` and the landing marks (`featureMark`, `connectorMark`) animate via `site.css` under `prefers-reduced-motion: no-preference` and stay static under `prefers-reduced-motion: reduce`.
- **Copy** lives in `src/messages/en.ts` and `src/messages/ru.ts`, both of the shape in `src/messages/types.ts`, and follows [WRITING.md](../../docs/WRITING.md). Russian copy writes non-breaking spaces as `\u00a0`, like the panel catalogs. Backticks mark inline code.
- **Pictures:** brand logos come from `docs/design/logo/`, and localized light/dark panel screens live in `public/screens/{en,ru}/{light,dark}/` (captured via `apps/web/screens/site.capture.ts`).
- **Link previews:** `public/og.png` and `public/og-ru.png` (1200×630, `og:image` and `twitter:image` of each locale) and `social/github.png` (1280×640, the repository's social preview) are rendered from `social/card.ts`: the wordmark, the hero title and steps, and the localized request screen, in the `tokens.css` palette with the bundled fonts and no network. Rebuild them with `bun run --cwd apps/site social` after changing any of these. GitHub does not take the preview from the repository: a maintainer uploads `social/github.png` in **Settings → General → Social preview**.
- `index.html`, `ru/index.html` and `404.html` are stubs: `vite.config.ts` renders each page with `src/render.ts`.
- **Build inputs** are everything above plus `.tool-versions`, the root `package.json`, `bun.lock` and the workflow. The `paths` filter of the workflow's `push` trigger lists them all: a new input joins it in the same pull request, or a change to that input alone waits for the next release or a manual run.

| Command (repository root) | What it does |
|---|---|
| `bun run site:dev` | Dev server with the same pages |
| `bun run site:build` | Builds `apps/site/dist` |
| `bun run site:check` | Checks the build: anchors, local files, sitemap, repository paths and headings behind GitHub links, no executable script, valid JSON-LD, no resource from another site |
