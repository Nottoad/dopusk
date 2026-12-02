import type { Item, Messages, RepoLink } from "./messages/types.ts";

export const SITE_URL = "https://dopusk.dev";
export const REPO_URL = "https://github.com/Nottoad/dopusk";
/** Published under a fixed name so that link previews keep working across builds. */
export const OG_IMAGE = { source: "docs/screens/readme/hero-light.png", width: 1800, height: 1100 };

const CSP =
  "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'";

const STAND_COMMANDS = [
  `git clone ${REPO_URL}.git && cd dopusk`,
  "bun install",
  "bun run stand:up",
  "bun run stand:seed",
];

/** Turns a repository path into a URL relative to the page being rendered. */
export type AssetUrl = (repoPath: string) => string;

function esc(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function inline(text: string): string {
  return esc(text).replace(/`([^`]+)`/g, "<code>$1</code>");
}

export function repoUrl(path: string): string {
  const [target = "", fragment] = path.split("#");
  const kind = target.endsWith("/") ? "tree" : "blob";
  return `${REPO_URL}/${kind}/main/${target.replace(/\/$/, "")}${fragment ? `#${fragment}` : ""}`;
}

function repoLink(link: RepoLink): string {
  return `<a href="${repoUrl(link.path)}">${esc(link.label)}</a>`;
}

function themed(asset: AssetUrl, light: string, dark: string, img: string): string {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="${asset(dark)}"><img src="${asset(light)}" ${img}></picture>`;
}

function wordmark(asset: AssetUrl, home: string): string {
  const logo = themed(
    asset,
    "docs/design/logo/wordmark.svg",
    "docs/design/logo/wordmark-dark.svg",
    'alt="dopusk" width="71" height="24"',
  );
  return `<a class="site-brand" href="${home}">${logo}</a>`;
}

function head(
  m: Messages,
  all: readonly Messages[],
  asset: AssetUrl,
  page: { title: string; description?: string; indexed: boolean },
): string {
  const url = `${SITE_URL}${m.path}`;
  const seo = page.indexed
    ? [
        `<meta name="description" content="${esc(page.description ?? "")}">`,
        `<link rel="canonical" href="${url}">`,
        ...all.map(
          (l) => `<link rel="alternate" hreflang="${l.locale}" href="${SITE_URL}${l.path}">`,
        ),
        `<link rel="alternate" hreflang="x-default" href="${SITE_URL}/">`,
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="dopusk">',
        `<meta property="og:url" content="${url}">`,
        `<meta property="og:title" content="${esc(page.title)}">`,
        `<meta property="og:description" content="${esc(page.description ?? "")}">`,
        `<meta property="og:locale" content="${m.ogLocale}">`,
        ...all
          .filter((l) => l !== m)
          .map((l) => `<meta property="og:locale:alternate" content="${l.ogLocale}">`),
        `<meta property="og:image" content="${SITE_URL}/og.png">`,
        `<meta property="og:image:width" content="${OG_IMAGE.width}">`,
        `<meta property="og:image:height" content="${OG_IMAGE.height}">`,
        `<meta property="og:image:alt" content="${esc(m.hero.imageAlt)}">`,
        '<meta name="twitter:card" content="summary_large_image">',
      ]
    : ['<meta name="robots" content="noindex">'];
  return [
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    '<meta name="color-scheme" content="light dark">',
    `<title>${esc(page.title)}</title>`,
    ...seo,
    `<link rel="icon" href="${asset("docs/design/logo/favicon.ico")}" sizes="48x48">`,
    `<link rel="icon" href="${asset("docs/design/logo/app-icon.svg")}" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="${asset("docs/design/logo/png/app-icon-180.png")}">`,
    `<link rel="stylesheet" href="${asset("apps/site/src/site.css")}">`,
    "</head>",
  ].join("\n");
}

function section(id: string, title: string, body: string, extraClass = ""): string {
  return `<section id="${id}" class="panel site-sec${extraClass}" aria-labelledby="${id}-h">
<h2 id="${id}-h" class="site-h2">${esc(title)}</h2>
${body}
</section>`;
}

function item(i: Item, extra = ""): string {
  return `<div class="site-item"><h3 class="site-h3">${esc(i.title)}</h3><p class="site-tx">${inline(i.text)}</p>${extra}</div>`;
}

function list(points: readonly string[]): string {
  return `<ul class="site-list">${points.map((p) => `<li>${inline(p)}</li>`).join("")}</ul>`;
}

export function renderHome(m: Messages, all: readonly Messages[], asset: AssetUrl): string {
  const other = all.filter((l) => l !== m);
  const nav = [
    ["features", m.nav.features],
    ["how-it-runs", m.nav.runs],
    ["install", m.nav.install],
    ["documentation", m.nav.docs],
  ]
    .map(([id, label]) => `<a href="#${id}">${esc(label ?? "")}</a>`)
    .join("");
  const languages = other
    .map(
      (l) =>
        `<a class="site-lang" href="${l.path}" hreflang="${l.locale}" lang="${l.locale}">${esc(l.languageName)}</a>`,
    )
    .join("");
  const hero = themed(
    asset,
    "docs/screens/readme/hero-light.png",
    "docs/screens/readme/hero-dark.png",
    `class="site-shot" width="${OG_IMAGE.width}" height="${OG_IMAGE.height}" alt="${esc(m.hero.imageAlt)}"`,
  );
  const steps = m.lifecycle.steps
    .map(
      (s, i) =>
        `<li class="site-item"><span class="site-num" aria-hidden="true">${i + 1}</span><h3 class="site-h3">${esc(s.title)}</h3><p class="site-tx">${inline(s.text)}</p></li>`,
    )
    .join("");
  const commands = STAND_COMMANDS.map(esc).join("\n");

  return `<!doctype html>
<html lang="${m.locale}" class="dk">
${head(m, all, asset, { title: m.meta.title, description: m.meta.description, indexed: true })}
<body>
<a class="site-skip" href="#main">${esc(m.skip)}</a>
<header class="site-bar"><div class="site-wrap site-top">
${wordmark(asset, m.path)}
<nav class="site-nav" aria-label="${esc(m.nav.label)}">${nav}</nav>
<div class="site-acts">${languages}<a class="btn s" href="${REPO_URL}">${esc(m.nav.github)}</a></div>
</div></header>
<main id="main" class="site-wrap site-main">
<section class="panel" aria-labelledby="top-h">
<div class="site-hero">
<h1 id="top-h" class="site-h1">${esc(m.hero.title)}</h1>
<p class="site-lead">${inline(m.hero.lead)}</p>
<div class="site-btns"><a class="btn p m" href="#install">${esc(m.hero.primary)}</a><a class="btn s m" href="${REPO_URL}">${esc(m.hero.secondary)}</a></div>
<p class="site-status">${esc(m.hero.status)}</p>
</div>
${hero}
</section>
${section("why", m.why.title, `<div class="site-cols">${m.why.items.map((i) => item(i)).join("")}</div>`)}
${section("lifecycle", m.lifecycle.title, `<ol class="site-steps">${steps}</ol>`)}
${section(
  "features",
  m.features.title,
  `<div class="site-cols">${m.features.groups
    .map(
      (g) =>
        `<div class="site-item"><h3 class="site-h3">${esc(g.title)}</h3>${list(g.points)}</div>`,
    )
    .join("")}</div>`,
)}
${section("connectors", m.connectors.title, `<div class="site-cols">${m.connectors.items.map((i) => item(i)).join("")}</div>`)}
${section(
  "how-it-runs",
  m.runs.title,
  `<p class="site-lead">${inline(m.runs.lead)}</p>
<pre class="site-pre" role="img" aria-label="${esc(m.runs.diagramLabel)}" tabindex="0">${esc(m.runs.diagram)}</pre>
${list(m.runs.facts)}
<p class="site-tx">${repoLink(m.runs.link)}</p>`,
)}
${section(
  "install",
  m.install.title,
  `<div class="site-cols lead-wide">${item(
    m.install.stand,
    `<pre class="site-pre fill" tabindex="0"><code>${commands}</code></pre><p class="site-tx">${repoLink(m.install.stand.link)}</p>`,
  )}${m.install.options.map((o) => item(o, `<p class="site-tx">${repoLink(o.link)}</p>`)).join("")}</div>`,
)}
${section(
  "documentation",
  m.docs.title,
  `${m.docs.note ? `<p class="site-tx">${esc(m.docs.note)}</p>` : ""}<div class="site-cols">${m.docs.groups
    .map(
      (g) =>
        `<div class="site-item"><h3 class="site-h3">${esc(g.title)}</h3><ul class="site-list plain">${g.links.map((l) => `<li>${repoLink(l)}</li>`).join("")}</ul></div>`,
    )
    .join("")}</div>`,
)}
</main>
<footer class="site-bar end"><div class="site-wrap site-foot">
${repoLink({ label: m.footer.license, path: "LICENSE" })}
<span>${esc(m.footer.copyright)}</span>
<span class="sp"></span>
<a href="${REPO_URL}">${esc(m.footer.github)}</a>
${repoLink({ label: m.footer.security, path: "SECURITY.md" })}
<span>${esc(m.footer.privacy)}</span>
</div></footer>
</body>
</html>
`;
}

export function renderNotFound(all: readonly Messages[], asset: AssetUrl): string {
  const [first] = all;
  if (!first) throw new Error("no locale to render the 404 page");
  const blocks = all
    .map((m, i) => {
      const tag = i === 0 ? "h1" : "h2";
      return `<section class="panel site-sec site-404" lang="${m.locale}">
<${tag} class="site-h2">${esc(m.notFound.title)}</${tag}>
<p class="site-tx">${esc(m.notFound.text)}</p>
<div class="site-btns"><a class="btn s m" href="${m.path}">${esc(m.notFound.home)}</a></div>
</section>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="${first.locale}" class="dk">
${head(first, all, asset, { title: `${first.notFound.title} — dopusk`, indexed: false })}
<body>
<header class="site-bar"><div class="site-wrap site-top">${wordmark(asset, first.path)}</div></header>
<main class="site-wrap site-main">
${blocks}
</main>
</body>
</html>
`;
}
