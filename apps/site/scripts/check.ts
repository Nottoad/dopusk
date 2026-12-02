import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { REPO_URL, SITE_URL } from "../src/render.ts";

interface Ref {
  page: string;
  url: string;
  resource: boolean;
}

const siteDir = resolve(import.meta.dir, "..");
const distDir = join(siteDir, "dist");
/** The demo panel: a separate app with its own scripts and policy, built by `site.yml`. */
const DEMO_DIR = "demo";
const repoRoot = resolve(siteDir, "../..");
const REPO_FILE_RE = new RegExp(`^${REPO_URL}/(blob|tree)/main/([^#?]+)(?:#(.+))?$`);
const RESOURCE_ATTRS: Record<string, string[]> = {
  img: ["src", "srcset"],
  source: ["src", "srcset"],
  script: ["src"],
  iframe: ["src"],
  video: ["src", "poster"],
  audio: ["src"],
  object: ["data"],
  embed: ["src"],
};

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

function trackedFiles(): Set<string> {
  const proc = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: repoRoot });
  if (proc.exitCode !== 0) throw new Error(`git ls-files failed: ${proc.stderr.toString()}`);
  return new Set(proc.stdout.toString().split("\0").filter(Boolean));
}

/** GitHub heading anchors: lowercase, punctuation dropped, spaces to hyphens. */
function markdownAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  for (const [, heading = ""] of markdown.matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    anchors.add(
      heading
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, "")
        .replace(/\s/g, "-"),
    );
  }
  return anchors;
}

/** Built file for a site path: `/ru/` → `ru/index.html`. */
function distFile(path: string): string {
  const clean = decodeURIComponent(path.replace(/^\//, ""));
  return clean === "" || clean.endsWith("/") ? `${clean}index.html` : clean;
}

async function scanPage(
  page: string,
  html: string,
): Promise<{ ids: Set<string>; refs: Ref[]; jsonLdErrors: string[]; seoErrors: string[] }> {
  const ids = new Set<string>();
  const refs: Ref[] = [];
  const jsonLdErrors: string[] = [];
  const seoErrors: string[] = [];
  let h1Count = 0;
  let inJsonLd = false;
  let jsonLdBuffer = "";

  const add = (url: string | null, resource: boolean) => {
    if (url) refs.push({ page, url: url.trim(), resource });
  };
  await new HTMLRewriter()
    .on("*", {
      element(el) {
        const id = el.getAttribute("id");
        if (id) ids.add(id);
        const tag = el.tagName.toLowerCase();
        if (tag === "h1") h1Count += 1;
        if (tag === "script") {
          const type = el.getAttribute("type")?.trim().toLowerCase() ?? "";
          const src = el.getAttribute("src");
          if (type === "application/ld+json" && !src) {
            inJsonLd = true;
            jsonLdBuffer = "";
            el.onEndTag(() => {
              inJsonLd = false;
              try {
                const parsed: unknown = JSON.parse(jsonLdBuffer);
                if (
                  typeof parsed !== "object" ||
                  parsed === null ||
                  !("@context" in parsed) ||
                  !("@type" in parsed)
                ) {
                  jsonLdErrors.push(`dist/${page}: JSON-LD must define @context and @type`);
                }
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                jsonLdErrors.push(`dist/${page}: invalid JSON-LD (${msg})`);
              }
            });
          } else {
            refs.push({ page, url: "<script>", resource: true });
          }
        }
        if (tag === "img") {
          if (!el.getAttribute("alt")?.trim()) {
            seoErrors.push(`dist/${page}: <img> missing non-empty alt`);
          }
          const w = Number(el.getAttribute("width"));
          const h = Number(el.getAttribute("height"));
          if (!Number.isInteger(w) || w <= 0 || !Number.isInteger(h) || h <= 0) {
            seoErrors.push(`dist/${page}: <img> missing positive integer width/height`);
          }
        }
        if (tag === "a") add(el.getAttribute("href"), false);
        if (tag === "link") {
          const rel = el.getAttribute("rel") ?? "";
          add(el.getAttribute("href"), !/\b(?:canonical|alternate)\b/.test(rel));
        }
        if (tag === "meta") {
          const key = el.getAttribute("property") ?? el.getAttribute("name") ?? "";
          if (/^(?:og:url|og:image|twitter:image)$/.test(key)) {
            add(el.getAttribute("content"), true);
          }
        }
        for (const attr of RESOURCE_ATTRS[tag] ?? []) {
          const value = el.getAttribute(attr);
          if (!value) continue;
          for (const candidate of attr === "srcset" ? value.split(",") : [value]) {
            add(candidate.trim().split(/\s+/)[0] ?? "", true);
          }
        }
      },
      text(chunk) {
        if (inJsonLd) jsonLdBuffer += chunk.text;
      },
    })
    .transform(new Response(html))
    .text();
  if (h1Count !== 1) {
    seoErrors.push(`dist/${page}: expected 1 <h1>, found ${h1Count}`);
  }
  return { ids, refs, jsonLdErrors, seoErrors };
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * A commit without the demo mode still builds `demo/index.html`, but as the regular panel loading
 * from `/assets/`. Everything the page loads, and the mock worker, has to be a built file under the
 * demo; the entry has to be a script, not a page the server would answer instead.
 */
export async function demoErrors(dist = distDir): Promise<string[]> {
  const page = `${DEMO_DIR}/index.html`;
  if (!isFile(join(dist, page))) {
    return [
      `apps/site/dist/${page} is missing: run \`bun run --cwd apps/web build --mode demo --outDir ../site/dist/${DEMO_DIR}\``,
    ];
  }
  const loads: { url: string; entry: boolean }[] = [];
  await new HTMLRewriter()
    .on("script[src]", {
      element(el) {
        loads.push({
          url: el.getAttribute("src") ?? "",
          entry: el.getAttribute("type") === "module",
        });
      },
    })
    .on("link[href]", {
      element(el) {
        if (/\b(?:stylesheet|modulepreload|icon)\b/.test(el.getAttribute("rel") ?? "")) {
          loads.push({ url: el.getAttribute("href") ?? "", entry: false });
        }
      },
    })
    .transform(new Response(readFileSync(join(dist, page), "utf8")))
    .text();

  const errors: string[] = [];
  if (!loads.some((load) => load.entry)) {
    errors.push(`dist/${page}: no module script, the demo cannot start`);
  }
  for (const { url, entry } of loads) {
    if (!url.startsWith(`/${DEMO_DIR}/`)) {
      errors.push(`dist/${page}: ${url} loads from outside /${DEMO_DIR}/`);
    } else if (entry && !url.endsWith(".js")) {
      errors.push(`dist/${page}: ${url} is the entry but not a .js file`);
    } else if (!isFile(join(dist, decodeURIComponent(url.slice(1))))) {
      errors.push(`dist/${page}: ${url} is not a built file under dist${url}`);
    }
  }
  if (!isFile(join(dist, DEMO_DIR, "mockServiceWorker.js"))) {
    errors.push(
      `dist/${DEMO_DIR}/mockServiceWorker.js is not a built file: the demo has no mock worker`,
    );
  }
  return errors;
}

async function main(): Promise<string[]> {
  if (!existsSync(join(distDir, "index.html"))) {
    return ["apps/site/dist/index.html is missing: run `bun run site:build` first"];
  }
  const errors = await demoErrors();
  const files = listFiles(distDir)
    .map((f) => relative(distDir, f).replaceAll("\\", "/"))
    .filter((f) => !f.startsWith(`${DEMO_DIR}/`));
  for (const file of files.filter((f) => f.endsWith(".js") || f.endsWith(".mjs"))) {
    errors.push(`dist/${file}: the site ships no script`);
  }

  const pages = new Map<
    string,
    { ids: Set<string>; refs: Ref[]; jsonLdErrors: string[]; seoErrors: string[] }
  >();
  for (const page of files.filter((f) => f.endsWith(".html"))) {
    const scanned = await scanPage(page, readFileSync(join(distDir, page), "utf8"));
    pages.set(page, scanned);
    errors.push(...scanned.jsonLdErrors, ...scanned.seoErrors);
  }

  const sitemap = readFileSync(join(distDir, "sitemap.xml"), "utf8");
  const sitemapRefs = [...sitemap.matchAll(/(?:<loc>|href=")([^<"]+)/g)].map(([, url = ""]) => ({
    page: "sitemap.xml",
    url,
    resource: false,
  }));
  const robots = readFileSync(join(distDir, "robots.txt"), "utf8");
  const robotsRefs = [...robots.matchAll(/^Sitemap:\s*(\S+)/gm)].map(([, url = ""]) => ({
    page: "robots.txt",
    url,
    resource: false,
  }));

  const tracked = trackedFiles();
  const trackedDirs = new Set(
    [...tracked].flatMap((f) => f.split("/").map((_, i, parts) => parts.slice(0, i).join("/"))),
  );
  let checked = 0;

  for (const ref of [
    ...[...pages.values()].flatMap((p) => p.refs),
    ...sitemapRefs,
    ...robotsRefs,
  ]) {
    checked += 1;
    const where = `dist/${ref.page}`;
    if (ref.url === "<script>") {
      errors.push(`${where}: <script> element; the page CSP forbids scripts`);
      continue;
    }
    if (ref.url.startsWith("#")) {
      if (!pages.get(ref.page)?.ids.has(ref.url.slice(1))) {
        errors.push(`${where}: anchor ${ref.url} has no element with that id`);
      }
      continue;
    }

    const own = ref.url.startsWith(`${SITE_URL}/`) ? ref.url.slice(SITE_URL.length) : ref.url;
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(own)) {
      if (ref.resource) {
        errors.push(`${where}: ${ref.url} loads a resource from another site`);
        continue;
      }
      const repo = own.match(REPO_FILE_RE);
      if (!repo) continue;
      const [, kind, path = "", fragment] = repo;
      if (kind === "blob" ? !tracked.has(path) : !trackedDirs.has(path)) {
        errors.push(
          `${where}: ${ref.url} points to ${path}, which is not a tracked ${kind === "blob" ? "file" : "directory"}`,
        );
      } else if (fragment && path.endsWith(".md")) {
        const anchors = markdownAnchors(readFileSync(join(repoRoot, path), "utf8"));
        if (!anchors.has(fragment)) errors.push(`${where}: ${ref.url} has no heading #${fragment}`);
      }
      continue;
    }

    const [pathPart = "", fragment] = own.split("#");
    const base = ref.page === "sitemap.xml" || ref.page === "robots.txt" ? "" : dirname(ref.page);
    const target = pathPart.startsWith("/")
      ? distFile(pathPart)
      : distFile(join(base, pathPart).replaceAll("\\", "/"));
    if (!existsSync(join(distDir, target))) {
      errors.push(`${where}: ${ref.url} points to dist/${target}, which was not built`);
    } else if (fragment && !pages.get(target)?.ids.has(fragment)) {
      errors.push(`${where}: ${ref.url} has no element with id ${fragment}`);
    }
  }

  if (errors.length === 0) {
    console.log(`site:check: ${pages.size} pages, ${checked} links and resources checked`);
  }
  return errors;
}

if (import.meta.main) {
  const errors = await main();
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exit(1);
}
