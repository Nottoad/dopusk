import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectorMark, featureMark, heroArt, stateArt } from "@dopusk/ui/art";
import { renderArchDiagram } from "./arch-diagram.ts";
import { icon } from "./icons.ts";
import type { Messages, RepoLink } from "./messages/types.ts";
import { notFoundLangScript } from "./not-found.ts";
import { themeScript } from "./theme.ts";

export const SITE_URL = "https://dopusk.dev";
export const REPO_URL = "https://github.com/nottoad/dopusk";

const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../public");
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function buildCsp(scripts: readonly string[]): string {
  const hashes = scripts
    .map((script) => `'sha256-${createHash("sha256").update(script).digest("base64")}'`)
    .join(" ");
  return `default-src 'none'; script-src ${hashes}; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'`;
}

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
    image: `${SITE_URL}/${m.ogImage}`,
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
  return `<a${cls} href="${esc(repoUrl(link.path))}">${esc(link.label)}</a>`;
}

function wordmark(asset: AssetUrl, home: string): string {
  return `<a class="site-brand" href="${home}">
<img class="site-light-img" src="${asset("docs/design/logo/wordmark.svg")}" alt="dopusk" width="71" height="24">
<img class="site-dark-img" src="${asset("docs/design/logo/wordmark-dark.svg")}" alt="dopusk" width="71" height="24">
</a>`;
}

function head(
  m: Messages,
  all: readonly Messages[],
  asset: AssetUrl,
  page: { title: string; description?: string; indexed: boolean; scripts?: readonly string[] },
): string {
  const url = `${SITE_URL}${m.path}`;
  const ogSize = pngSize(m.ogImage);
  const inlineScripts = [themeScript, ...(page.scripts ?? [])];
  const csp = buildCsp(inlineScripts);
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
        `<meta property="og:image" content="${SITE_URL}/${m.ogImage}">`,
        '<meta property="og:image:type" content="image/png">',
        `<meta property="og:image:width" content="${ogSize.width}">`,
        `<meta property="og:image:height" content="${ogSize.height}">`,
        `<meta property="og:image:alt" content="${esc(m.hero.imageAlt)}">`,
        '<meta name="twitter:card" content="summary_large_image">',
        `<meta name="twitter:image" content="${SITE_URL}/${m.ogImage}">`,
        `<script type="application/ld+json">${structuredData(m)}</script>`,
      ]
    : ['<meta name="robots" content="noindex">'];
  return [
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '<meta name="color-scheme" content="light dark">',
    ...inlineScripts.map((script) => `<script>${script}</script>`),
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

/** Title on the left, lead on the right: breaks the run of stacked headings on wide screens. */
function splitHead(id: string, eyebrow: string, title: string, lead: string): string {
  return `<div class="site-head-split">
<div class="site-head">
<span class="site-kicker">${esc(eyebrow)}</span>
<h2 id="${id}-h" class="site-h2">${esc(title)}</h2>
</div>
<p class="site-lead">${inline(lead)}</p>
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
    ["setup", m.nav.setup],
  ]
    .map(([id, label]) => `<a href="#${id}">${esc(label ?? "")}</a>`)
    .join("");
  const languages = other
    .map(
      (l) =>
        `<a class="site-lang" href="${l.path}" hreflang="${l.locale}" lang="${l.locale}">${icon("globe", 16)}<span>${esc(l.languageName)}</span></a>`,
    )
    .join("");
  const themes = ["system", "light", "dark"] as const;
  const themeOptions = themes
    .map((theme) => `<option value="${theme}">${esc(m.theme[theme])}</option>`)
    .join("");

  const heroGraphic = heroArt({
    theme: "vars",
    label: m.hero.artLabel,
    stations: m.hero.stations,
  });
  const dialStripHtml = m.hero.stations.map((s) => `<li>${esc(s)}</li>`).join("");

  const screenFallback = asset("docs/design/logo/app-icon.svg");
  const screen = (file: string, alt: string, cls: string): string =>
    (["light", "dark"] as const)
      .map((theme) => {
        const path = `screens/${m.locale}/${theme}/${file}`;
        const { width, height } = pngSize(path);
        const opposite = theme === "dark" ? "light" : "dark";
        // Browsers load lazy images eagerly with scripting disabled.
        return `<picture><source media="(scripting: none) and (prefers-color-scheme: ${opposite})" srcset="${screenFallback}"><img class="${cls} site-${theme}-img" src="/${path}" width="${width}" height="${height}" alt="${esc(alt)}" decoding="async" loading="lazy"></picture>`;
      })
      .join("");
  const windowBar = (title: string): string =>
    `<div class="site-window-bar" aria-hidden="true"><span class="site-dot"></span><span class="site-dot"></span><span class="site-dot"></span><span class="site-window-title">${esc(title)}</span></div>`;

  const groupTabs = m.panel.groups
    .map(
      (g, i) =>
        `<label class="site-grp-tab"><input class="site-grp-radio" type="radio" name="panel-group"${i === 0 ? " checked" : ""}><span class="site-ic sm">${icon(g.icon, 16)}</span><span class="site-grp-tx"><span class="site-h3">${esc(g.label)}</span><span class="site-tx site-grp-hint">${esc(g.hint)}</span></span></label>`,
    )
    .join("");
  const groupPanels = m.panel.groups
    .map((g) => {
      const frames = g.screens
        .map(
          (s) => `<figure class="site-gal-frame" data-screen="${s.id}">
<div class="site-window">${windowBar(s.label)}${screen(s.file, s.alt, "site-shot-img")}</div>
<figcaption class="site-shot-cap">${esc(s.caption)}</figcaption>
</figure>`,
        )
        .join("");
      const thumbs = g.screens
        .map(
          (s, i) =>
            `<label class="site-thumb"><input class="site-gal-radio" type="radio" name="panel-${g.id}"${i === 0 ? " checked" : ""}><span class="site-thumb-img" aria-hidden="true">${screen(s.file, s.label, "site-thumb-pic")}</span><span class="site-tx site-thumb-tx">${esc(s.label)}</span></label>`,
        )
        .join("");
      return `<div class="site-gal" data-group="${g.id}">
<div class="site-gal-stage">${frames}</div>
<div class="site-gal-thumbs" role="radiogroup" aria-label="${esc(g.label)}">${thumbs}</div>
</div>`;
    })
    .join("");

  const setupSteps = m.setup.steps
    .map(
      (step, i) => `<li class="site-step">
<span class="site-kicker site-step-n" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
<h3 class="site-h3">${esc(step.title)}</h3>
<p class="site-tx">${inline(step.text)}</p>
</li>`,
    )
    .join("");

  const featureCards = m.features.cards
    .map((c) => {
      const mark =
        "art" in c
          ? `<span class="site-art-mark" data-icon-slot="feature-${c.art}" aria-hidden="true">${featureMark(c.art, { size: 40, theme: "vars" })}</span>`
          : `<span class="site-ic md" aria-hidden="true">${icon(c.icon, 20)}</span>`;
      return `<article class="site-card">
${mark}
<h3 class="site-h3">${esc(c.title)}</h3>
<p class="site-tx">${inline(c.text)}</p>
</article>`;
    })
    .join("");

  const connectorCards = m.connectors.items
    .map((c) => {
      const mark =
        "kind" in c
          ? `<span class="site-art-mark" data-icon-slot="connector-${c.kind}" aria-hidden="true">${connectorMark(c.kind, { size: 48, theme: "vars" })}</span>`
          : `<span class="site-ic lg" data-icon-slot="connector-${esc(c.id)}" aria-hidden="true">${icon(c.icon, 24)}</span>`;
      const isKit = "kind" in c && c.kind === "kit";
      return `<article class="site-conn">
<div class="site-conn-top">
${mark}
<span class="tag${isKit ? " now" : ""}">${esc(c.badge)}</span>
</div>
<h3 class="site-h3">${esc(c.title)}</h3>
<p class="site-tx">${inline(c.text)}</p>
</article>`;
    })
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
${o.commands ? `<pre class="site-pre" tabindex="0"><code>${o.commands.map(esc).join("\n")}</code></pre>` : ""}
<div class="site-inst-act"><a class="btn p m" href="${esc("href" in o.link ? o.link.href : repoUrl(o.link.path))}">${esc(o.link.label)} ${icon("arrowUpRight", 15)}</a></div>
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
<div class="site-acts">${languages}<select id="site-theme" class="site-theme" aria-label="${esc(m.theme.label)}" autocomplete="off" hidden>${themeOptions}</select><a class="btn s" href="${REPO_URL}">${icon("star", 14)} ${esc(m.nav.star)}</a></div>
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
<a class="btn s l" href="/demo/">${esc(m.hero.demo)}</a>
</div>
<p class="site-status">${esc(m.hero.status)}</p>
</div>
<div class="site-art-stage">${heroGraphic}<ol class="site-dial-strip" aria-hidden="true">${dialStripHtml}</ol></div>
</div>
</section>

<section id="panel" class="site-band surface" aria-labelledby="panel-h">
<div class="site-wrap site-stack">
${splitHead("panel", m.panel.eyebrow, m.panel.title, m.panel.lead)}
<div class="site-shots">
<div class="site-grp-tabs" role="radiogroup" aria-label="${esc(m.panel.switcherLabel)}">${groupTabs}</div>
<div class="site-grp-panels">${groupPanels}</div>
</div>
</div>
</section>

<section id="features" class="site-band" aria-labelledby="features-h">
<div class="site-wrap site-stack">
${splitHead("features", m.features.eyebrow, m.features.title, m.features.lead)}
<div class="site-cards">${featureCards}</div>
</div>
</section>

<section id="connectors" class="site-band surface" aria-labelledby="connectors-h">
<div class="site-wrap site-stack">
${splitHead("connectors", m.connectors.eyebrow, m.connectors.title, m.connectors.lead)}
<div class="site-conns">${connectorCards}</div>
</div>
</section>

<section id="how-it-runs" class="site-band" aria-labelledby="how-it-runs-h">
<div class="site-wrap site-stack">
${splitHead("how-it-runs", m.runs.eyebrow, m.runs.title, m.runs.lead)}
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

<section id="setup" class="site-band" aria-labelledby="setup-h">
<div class="site-wrap site-stack">
<div class="site-setup">
<div class="site-setup-copy">
${sectionHead("setup", m.setup.eyebrow, m.setup.title, m.setup.lead)}
<p class="site-link-row">${repoLink(m.setup.link, "site-link")}</p>
</div>
<figure class="site-setup-shot">
<div class="site-window">${windowBar(m.setup.screen.label)}${screen("setup.png", m.setup.screen.alt, "site-shot-img")}</div>
</figure>
</div>
<div class="site-steps">
<ol class="site-step-list">${setupSteps}</ol>
<div class="site-result">
<span class="site-ic site-result-ic">${icon("inbox", 18)}</span>
<div class="site-result-tx">
<h3 class="site-h3">${esc(m.setup.result.title)}</h3>
<p class="site-tx">${inline(m.setup.result.text)}</p>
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

export function renderNotFound(
  m: Messages,
  all: readonly Messages[],
  asset: AssetUrl,
  fallback?: Messages,
): string {
  const art = stripInlineStyle(stateArt("notfound", { dir: "B", theme: "vars", size: "l" }));
  const scripts = fallback ? [notFoundLangScript(fallback)] : [];
  const fallbackHtml = fallback
    ? `<div class="site-acts site-404-fallback"><a class="site-lang" href="${fallback.path}404.html" hreflang="${fallback.locale}" lang="${fallback.locale}">${icon("globe", 16)}<span>${esc(fallback.languageName)}</span></a></div>`
    : "";
  return `<!doctype html>
<html lang="${m.locale}" class="dk">
${head(m, all, asset, { title: `${m.notFound.title} — dopusk`, indexed: false, scripts })}
<body>
<header class="site-bar"><div class="site-wrap site-top">${wordmark(asset, m.path)}${fallbackHtml}</div></header>
<main class="site-wrap site-404-main">
<div class="site-404-art">${art}</div>
<section class="site-404-block">
<h1 id="site-404-title" class="site-h2">${esc(m.notFound.title)}</h1>
<p id="site-404-text" class="site-tx">${esc(m.notFound.text)}</p>
<div class="site-btns"><a id="site-404-home" class="btn s m" href="${m.path}">${esc(m.notFound.home)}</a></div>
</section>
</main>
</body>
</html>
`;
}
