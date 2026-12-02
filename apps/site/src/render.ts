import { connectorMark, featureMark, heroArt, stateArt, stepMark } from "@dopusk/ui/art";
import { renderArchDiagram } from "./arch-diagram.ts";
import { icon } from "./icons.ts";
import type { Locale, Messages, RepoLink, ScreenShowcase } from "./messages/types.ts";

export const SITE_URL = "https://dopusk.dev";
export const REPO_URL = "https://github.com/Nottoad/dopusk";
/** Published under a fixed name so that link previews keep working across builds. */
export const OG_IMAGE = { source: "docs/screens/readme/hero-light.png", width: 1800, height: 1100 };

const CSP =
  "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'";

const STAND_COMMANDS = [
  `git clone ${REPO_URL}.git`,
  "cd dopusk && bun install",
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

function stripInlineStyle(svg: string): string {
  return svg.replace(/\s+style="[^"]*"/g, "");
}

export function repoUrl(path: string): string {
  const [target = "", fragment] = path.split("#");
  const kind = target.endsWith("/") ? "tree" : "blob";
  return `${REPO_URL}/${kind}/main/${target.replace(/\/$/, "")}${fragment ? `#${fragment}` : ""}`;
}

function repoLink(link: RepoLink, extraClass = ""): string {
  const cls = extraClass ? ` class="${extraClass}"` : "";
  return `<a${cls} href="${repoUrl(link.path)}">${esc(link.label)}</a>`;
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

function sectionHead(id: string, eyebrow: string, title: string, lead?: string): string {
  return `<div class="site-head">
<span class="site-kicker">${esc(eyebrow)}</span>
<h2 id="${id}-h" class="site-h2">${esc(title)}</h2>
${lead ? `<p class="site-lead">${inline(lead)}</p>` : ""}
</div>`;
}

function renderShowcase(showcase: ScreenShowcase, locale: Locale, eagerFirst: boolean): string {
  const group = `shot-group-${showcase.id}`;
  const radios = showcase.screens
    .map(
      (s, i) =>
        `<input class="site-shot-radio" type="radio" name="${group}" id="shot-${s.id}"${i === 0 ? " checked" : ""}>`,
    )
    .join("");
  const tabs = showcase.screens
    .map(
      (s) =>
        `<label class="site-shot-tab" for="shot-${s.id}">${icon(s.icon, 16)}<span>${esc(s.label)}</span></label>`,
    )
    .join("");
  const figures = showcase.screens
    .map((s, i) => {
      const lightSrc = `/screens/${locale}/light/${s.file}`;
      const darkSrc = `/screens/${locale}/dark/${s.file}`;
      const lazy = eagerFirst && i === 0 ? "" : ' loading="lazy"';
      return `<figure class="site-shot-panel" data-screen="${s.id}">
<div class="site-window">
<div class="site-window-bar" aria-hidden="true"><span class="site-dot"></span><span class="site-dot"></span><span class="site-dot"></span><span class="site-window-title">${esc(s.label)}</span></div>
<picture><source media="(prefers-color-scheme: dark)" srcset="${darkSrc}"><img class="site-shot-img" src="${lightSrc}" width="1440" height="900" alt="${esc(s.alt)}"${lazy}></picture>
</div>
<figcaption class="site-shot-cap">${esc(s.caption)}</figcaption>
</figure>`;
    })
    .join("");

  return `<section id="${showcase.id}" class="site-band" aria-labelledby="${showcase.id}-h">
<div class="site-wrap site-stack">
${sectionHead(showcase.id, showcase.eyebrow, showcase.title, showcase.lead)}
<div class="site-shots">
${radios}
<div class="site-shot-tabs" role="group" aria-label="${esc(showcase.switcherLabel)}">${tabs}</div>
<div class="site-shot-stage">${figures}</div>
</div>
</div>
</section>`;
}

export function renderHome(m: Messages, all: readonly Messages[], asset: AssetUrl): string {
  const other = all.filter((l) => l !== m);
  const year = String(new Date().getFullYear());
  const copyright = m.footer.copyright.replace("{year}", year);
  const nav = [
    ["how-it-works", m.nav.how],
    ["panel", m.nav.screens],
    ["features", m.nav.features],
    ["connectors", m.nav.connectors],
    ["how-it-runs", m.nav.runs],
    ["install", m.nav.install],
    ["documentation", m.nav.docs],
  ]
    .map(([id, label]) => `<a href="#${id}">${esc(label ?? "")}</a>`)
    .join("");
  const languages = other
    .map(
      (l) =>
        `<a class="site-lang" href="${l.path}" hreflang="${l.locale}" lang="${l.locale}">${icon("globe", 16)}<span>${esc(l.languageName)}</span></a>`,
    )
    .join("");

  const heroGraphic = heroArt({ theme: "vars", label: m.hero.artLabel });

  const stepsHtml = m.how.steps
    .map(
      (s, i) => `<li class="site-step">
<div class="site-step-top"><span class="site-art-mark" aria-hidden="true">${stepMark(s.art, { size: 48, theme: "vars" })}</span><span class="site-step-n" aria-hidden="true">0${i + 1}</span></div>
<h3 class="site-h3">${esc(s.title)}</h3>
<p class="site-tx">${inline(s.text)}</p>
</li>`,
    )
    .join("");

  const featureCards = m.features.cards
    .map(
      (c) => `<article class="site-card">
<span class="site-art-mark" aria-hidden="true">${featureMark(c.art, { size: 40, theme: "vars" })}</span>
<h3 class="site-h3">${esc(c.title)}</h3>
<p class="site-tx">${inline(c.text)}</p>
</article>`,
    )
    .join("");

  const connectorCards = m.connectors.items
    .map(
      (c) => `<article class="site-conn">
<div class="site-conn-top">
<span class="site-art-mark" aria-hidden="true">${connectorMark(c.kind, { size: 48, theme: "vars" })}</span>
<span class="tag${c.kind === "kit" ? " now" : ""}">${esc(c.badge)}</span>
</div>
<h3 class="site-h3">${esc(c.title)}</h3>
<p class="site-tx">${inline(c.text)}</p>
</article>`,
    )
    .join("");

  const archHtml = renderArchDiagram(m.runs.arch);
  const archFacts = m.runs.facts.map((f) => `<li class="site-fact">${inline(f)}</li>`).join("");

  const commands = STAND_COMMANDS.map(esc).join("\n");
  const deployOptions = m.install.options
    .map(
      (o) => `<div class="site-opt">
<div class="site-opt-head"><span class="site-ic sm" aria-hidden="true">${icon(o.icon, 16)}</span><h3 class="site-h3">${esc(o.title)}</h3></div>
<p class="site-tx">${inline(o.text)}</p>
<p class="site-link-row">${repoLink(o.link, "site-link")}</p>
</div>`,
    )
    .join("");

  const docsGroups = m.docs.groups
    .map(
      (g) => `<div class="site-doc-col">
<h3 class="site-doc-h">${esc(g.title)}</h3>
<ul class="site-doc-list">${g.links.map((l) => `<li>${repoLink(l)}</li>`).join("")}</ul>
</div>`,
    )
    .join("");

  return `<!doctype html>
<html lang="${m.locale}" class="dk">
${head(m, all, asset, { title: m.meta.title, description: m.meta.description, indexed: true })}
<body>
<a class="site-skip" href="#main">${esc(m.skip)}</a>
<header class="site-bar"><div class="site-wrap site-top">
${wordmark(asset, m.path)}
<nav class="site-nav" aria-label="${esc(m.nav.label)}">${nav}</nav>
<div class="site-acts">${languages}<a class="btn s" href="${REPO_URL}">${esc(m.nav.github)} ${icon("arrowUpRight", 14)}</a></div>
</div></header>

<main id="main" class="site-main">
<section class="site-band site-hero-band" aria-labelledby="top-h">
<div class="site-wrap site-hero-grid">
<div class="site-hero-copy">
<span class="site-pill-eyebrow">${esc(m.hero.eyebrow)}</span>
<h1 id="top-h" class="site-h1">${esc(m.hero.title)}</h1>
<p class="site-hero-lead">${inline(m.hero.lead)}</p>
<div class="site-btns">
<a class="btn p l" href="#install">${esc(m.hero.primary)}</a>
<a class="btn s l" href="${REPO_URL}">${esc(m.hero.secondary)}</a>
</div>
<p class="site-status">${esc(m.hero.status)}</p>
</div>
<div class="site-art-stage">${heroGraphic}</div>
</div>
</section>

<section id="how-it-works" class="site-band surface" aria-labelledby="how-it-works-h">
<div class="site-wrap site-stack">
${sectionHead("how-it-works", m.how.eyebrow, m.how.title, m.how.lead)}
<ol class="site-steps">${stepsHtml}</ol>
</div>
</section>

${renderShowcase(m.showcases.request, m.locale, true)}

<section id="features" class="site-band surface" aria-labelledby="features-h">
<div class="site-wrap site-stack">
${sectionHead("features", m.features.eyebrow, m.features.title, m.features.lead)}
<div class="site-cards">${featureCards}</div>
</div>
</section>

${renderShowcase(m.showcases.approve, m.locale, false)}

<section id="connectors" class="site-band surface" aria-labelledby="connectors-h">
<div class="site-wrap site-stack">
${sectionHead("connectors", m.connectors.eyebrow, m.connectors.title, m.connectors.lead)}
<div class="site-conns">${connectorCards}</div>
</div>
</section>

${renderShowcase(m.showcases.control, m.locale, false)}

<section id="how-it-runs" class="site-band surface" aria-labelledby="how-it-runs-h">
<div class="site-wrap site-stack">
${sectionHead("how-it-runs", m.runs.eyebrow, m.runs.title, m.runs.lead)}
${archHtml}
<ul class="site-facts">${archFacts}</ul>
<p class="site-link-row">${repoLink(m.runs.link, "site-link")}</p>
</div>
</section>

<section id="install" class="site-band site-cta-band" aria-labelledby="install-h">
<div class="site-wrap">
<div class="site-cta-box">
<div class="site-cta-copy">
${sectionHead("install", m.install.eyebrow, m.install.title, m.install.lead)}
<div class="site-opts">${deployOptions}</div>
</div>
<div class="site-cta-term">
<div class="site-term-head"><span class="site-ic sm" aria-hidden="true">${icon("terminal", 14)}</span><span>${esc(m.install.standHeader)}</span></div>
<pre class="site-pre" tabindex="0"><code>${commands}</code></pre>
<p class="site-term-note">${esc(m.install.standNote)}</p>
<div class="site-btns">
<a class="btn p m" href="${repoUrl(m.install.standLink.path)}">${esc(m.install.standCta)}</a>
<a class="btn s m" href="${REPO_URL}">${esc(m.install.githubCta)}</a>
</div>
</div>
</div>
</div>
</section>
</main>

<footer id="documentation" class="site-footer" aria-labelledby="documentation-h">
<div class="site-wrap">
<div class="site-docs">
<div class="site-docs-brand">
${wordmark(asset, m.path)}
<h2 id="documentation-h" class="site-doc-title">${esc(m.docs.title)}</h2>
${m.docs.note ? `<p class="site-doc-note">${esc(m.docs.note)}</p>` : ""}
</div>
<div class="site-docs-grid">${docsGroups}</div>
</div>
<div class="site-foot">
<span>${esc(copyright)}</span>
${repoLink({ label: m.footer.license, path: "LICENSE" })}
<span class="sp"></span>
<a href="${REPO_URL}">${esc(m.footer.github)}</a>
${repoLink({ label: m.footer.security, path: "SECURITY.md" })}
<span>${esc(m.footer.privacy)}</span>
</div>
</div>
</footer>
</body>
</html>
`;
}

export function renderNotFound(all: readonly Messages[], asset: AssetUrl): string {
  const [first] = all;
  if (!first) throw new Error("no locale to render the 404 page");
  const art = stripInlineStyle(stateArt("notfound", { dir: "B", theme: "vars", size: "l" }));
  const blocks = all
    .map((m, i) => {
      const tag = i === 0 ? "h1" : "h2";
      return `<section class="site-404-block" lang="${m.locale}">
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
<main class="site-wrap site-404-main">
<div class="site-404-art">${art}</div>
<div class="site-404-grid">${blocks}</div>
</main>
</body>
</html>
`;
}
