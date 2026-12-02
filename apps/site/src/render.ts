import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectorMark, featureMark, heroArt, stateArt } from "@dopusk/ui/art";
import { renderArchDiagram } from "./arch-diagram.ts";
import { icon } from "./icons.ts";
import type { Messages, RepoLink } from "./messages/types.ts";

export const SITE_URL = "https://dopusk.dev";
export const REPO_URL = "https://github.com/Nottoad/dopusk";
/** Published under a fixed name so that link previews keep working across builds. */
export const OG_IMAGE = { source: "docs/screens/readme/hero-light.png", width: 1800, height: 1100 };

const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../public");
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CSP =
  "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'";

/** Turns a repository path into a URL relative to the page being rendered. */
export type AssetUrl = (repoPath: string) => string;

const pngSizeCache = new Map<string, { width: number; height: number }>();

function pngSize(publicRelPath: string): { width: number; height: number } {
  const cached = pngSizeCache.get(publicRelPath);
  if (cached) return cached;
  const header = readFileSync(join(PUBLIC_DIR, publicRelPath)).subarray(0, 24);
  if (
    header.length < 24 ||
    !header.subarray(0, 8).equals(PNG_SIGNATURE) ||
    header.toString("ascii", 12, 16) !== "IHDR"
  ) {
    throw new Error(`Invalid PNG header: ${publicRelPath}`);
  }
  const size = { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
  pngSizeCache.set(publicRelPath, size);
  return size;
}

function structuredData(m: Messages): string {
  const data = {
    "@context": "https://schema.org",
    "@type": ["SoftwareApplication", "SoftwareSourceCode"],
    name: "dopusk",
    description: m.meta.description,
    url: `${SITE_URL}${m.path}`,
    inLanguage: m.locale,
    applicationCategory: "SecurityApplication",
    operatingSystem: "Linux, Docker, Kubernetes",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    license: "https://opensource.org/licenses/Apache-2.0",
    codeRepository: REPO_URL,
    programmingLanguage: "TypeScript",
    image: `${SITE_URL}/og.png`,
    author: {
      "@type": "Person",
      name: "Nikolai Markov",
    },
  };
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}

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
        '<meta property="og:image:type" content="image/png">',
        `<meta property="og:image:width" content="${OG_IMAGE.width}">`,
        `<meta property="og:image:height" content="${OG_IMAGE.height}">`,
        `<meta property="og:image:alt" content="${esc(m.hero.imageAlt)}">`,
        '<meta name="twitter:card" content="summary_large_image">',
        `<script type="application/ld+json">${structuredData(m)}</script>`,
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

export function renderHome(m: Messages, all: readonly Messages[], asset: AssetUrl): string {
  const other = all.filter((l) => l !== m);
  const year = String(new Date().getFullYear());
  const copyright = m.footer.copyright.replace("{year}", year);
  const nav = [
    ["panel", m.nav.screens],
    ["features", m.nav.features],
    ["connectors", m.nav.connectors],
    ["how-it-runs", m.nav.runs],
    ["install", m.nav.install],
  ]
    .map(([id, label]) => `<a href="#${id}">${esc(label ?? "")}</a>`)
    .join("");
  const languages = other
    .map(
      (l) =>
        `<a class="site-lang" href="${l.path}" hreflang="${l.locale}" lang="${l.locale}">${icon("globe", 16)}<span>${esc(l.languageName)}</span></a>`,
    )
    .join("");

  const heroGraphic = heroArt({
    theme: "vars",
    label: m.hero.artLabel,
    stations: m.hero.stations,
  });
  const dialStripHtml = m.hero.stations.map((s) => `<li>${esc(s)}</li>`).join("");

  const screenRadios = m.panel.screens
    .map(
      (s, i) =>
        `<input class="site-shot-radio" type="radio" name="panel-screen" id="shot-${s.id}"${i === 0 ? " checked" : ""}>`,
    )
    .join("");
  const screenTabs = m.panel.screens
    .map(
      (s) =>
        `<label class="site-shot-tab" for="shot-${s.id}">${icon(s.icon, 16)}<span>${esc(s.label)}</span></label>`,
    )
    .join("");
  const screenFigures = m.panel.screens
    .map((s, i) => {
      const lightRel = `screens/${m.locale}/light/${s.file}`;
      const darkRel = `screens/${m.locale}/dark/${s.file}`;
      const lightSize = pngSize(lightRel);
      const darkSize = pngSize(darkRel);
      const lazy = i === 0 ? "" : ' loading="lazy"';
      return `<figure class="site-shot-panel" data-screen="${s.id}">
<div class="site-window">
<div class="site-window-bar" aria-hidden="true"><span class="site-dot"></span><span class="site-dot"></span><span class="site-dot"></span><span class="site-window-title">${esc(s.label)}</span></div>
<picture><source media="(prefers-color-scheme: dark)" srcset="/${darkRel}" width="${darkSize.width}" height="${darkSize.height}"><img class="site-shot-img" src="/${lightRel}" width="${lightSize.width}" height="${lightSize.height}" alt="${esc(s.alt)}" decoding="async"${lazy}></picture>
</div>
<figcaption class="site-shot-cap">${esc(s.caption)}</figcaption>
</figure>`;
    })
    .join("");

  const featureCards = m.features.cards
    .map(
      (c) => `<article class="site-card">
<span class="site-art-mark" data-icon-slot="feature-${c.art}" aria-hidden="true">${featureMark(c.art, { size: 40, theme: "vars" })}</span>
<h3 class="site-h3">${esc(c.title)}</h3>
<p class="site-tx">${inline(c.text)}</p>
</article>`,
    )
    .join("");

  const connectorCards = m.connectors.items
    .map(
      (c) => `<article class="site-conn">
<div class="site-conn-top">
<span class="site-art-mark" data-icon-slot="connector-${c.kind}" aria-hidden="true">${connectorMark(c.kind, { size: 48, theme: "vars" })}</span>
<span class="tag${c.kind === "kit" ? " now" : ""}">${esc(c.badge)}</span>
</div>
<h3 class="site-h3">${esc(c.title)}</h3>
<p class="site-tx">${inline(c.text)}</p>
</article>`,
    )
    .join("");

  const archHtml = renderArchDiagram(m.runs.arch);
  const archFacts = m.runs.facts.map((f) => `<li class="site-fact">${inline(f)}</li>`).join("");

  const installRadios = m.install.methods
    .map(
      (o, i) =>
        `<input class="site-inst-radio" type="radio" name="install-method" id="inst-${o.id}"${i === 0 ? " checked" : ""}>`,
    )
    .join("");
  const installTabs = m.install.methods
    .map(
      (o) =>
        `<label class="site-inst-tab" for="inst-${o.id}">${icon(o.icon, 16)}<span>${esc(o.label)}</span></label>`,
    )
    .join("");
  const installPanels = m.install.methods
    .map(
      (o) => `<div class="site-inst-panel" data-install="${o.id}">
<p class="site-inst-sum">${inline(o.summary)}</p>
<pre class="site-pre" tabindex="0"><code>${o.commands.map(esc).join("\n")}</code></pre>
<div class="site-inst-act"><a class="btn p m" href="${repoUrl(o.link.path)}">${esc(o.link.label)} ${icon("arrowUpRight", 15)}</a></div>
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
<div class="site-art-stage">${heroGraphic}<ol class="site-dial-strip" aria-hidden="true">${dialStripHtml}</ol></div>
</div>
</section>

<section id="panel" class="site-band surface" aria-labelledby="panel-h">
<div class="site-wrap site-stack">
${sectionHead("panel", m.panel.eyebrow, m.panel.title, m.panel.lead)}
<div class="site-shots">
${screenRadios}
<div class="site-shot-tabs" role="group" aria-label="${esc(m.panel.switcherLabel)}">${screenTabs}</div>
<div class="site-shot-stage">${screenFigures}</div>
</div>
</div>
</section>

<section id="features" class="site-band" aria-labelledby="features-h">
<div class="site-wrap site-stack">
${sectionHead("features", m.features.eyebrow, m.features.title, m.features.lead)}
<div class="site-cards">${featureCards}</div>
</div>
</section>

<section id="connectors" class="site-band surface" aria-labelledby="connectors-h">
<div class="site-wrap site-stack">
${sectionHead("connectors", m.connectors.eyebrow, m.connectors.title, m.connectors.lead)}
<div class="site-conns">${connectorCards}</div>
</div>
</section>

<section id="how-it-runs" class="site-band" aria-labelledby="how-it-runs-h">
<div class="site-wrap site-stack">
${sectionHead("how-it-runs", m.runs.eyebrow, m.runs.title, m.runs.lead)}
${archHtml}
<ul class="site-facts">${archFacts}</ul>
<p class="site-link-row">${repoLink(m.runs.link, "site-link")}</p>
</div>
</section>

<section id="install" class="site-band surface site-cta-band" aria-labelledby="install-h">
<div class="site-wrap">
<div class="site-inst-box">
${sectionHead("install", m.install.eyebrow, m.install.title, m.install.lead)}
<div class="site-inst">
${installRadios}
<div class="site-inst-tabs" role="group" aria-label="${esc(m.install.switcherLabel)}">${installTabs}</div>
<div class="site-inst-stage">${installPanels}</div>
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
