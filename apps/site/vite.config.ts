import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { en } from "./src/messages/en.ts";
import { ru } from "./src/messages/ru.ts";
import type { Messages } from "./src/messages/types.ts";
import { OG_IMAGE, renderHome, renderNotFound } from "./src/render.ts";

const siteDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(siteDir, "../..");
const locales: readonly Messages[] = [en, ru];

// The HTML entries are stubs: each page is rendered from the messages of its locale.
function pages(): Plugin {
  return {
    name: "dopusk-site-pages",
    transformIndexHtml: {
      order: "pre",
      handler(_html, ctx) {
        const page = relative(siteDir, ctx.filename).replaceAll("\\", "/");
        const toRoot = relative(dirname(ctx.filename), repoRoot).replaceAll("\\", "/");
        // The dev server keeps relative URLs as they are, so it gets paths it serves from outside the app root.
        const asset = ctx.server
          ? (repoPath: string) => `/@fs${resolve(repoRoot, repoPath)}`
          : (repoPath: string) => `${toRoot}/${repoPath}`;
        if (page === "404.html") return renderNotFound(locales, asset);
        const messages = locales.find((m) => `${m.path.slice(1)}index.html` === page);
        if (!messages) throw new Error(`No locale renders ${page}`);
        return renderHome(messages, locales, asset);
      },
    },
  };
}

// The dark palette lives only in tokens.css as `.dk.dark`; the site follows the system theme without script.
function systemDark(): Plugin {
  return {
    name: "dopusk-site-system-dark",
    transform(code, id) {
      if (!id.split("?")[0]?.endsWith("/apps/site/src/site.css")) return null;
      const block = code.match(/\.dk\.dark\s*\{([^}]*)\}/);
      if (!block) throw new Error("tokens.css: the .dk.dark block was not found");
      return `${code}\n@media (prefers-color-scheme: dark) { .dk { ${block[1]} } }\n`;
    },
  };
}

function ogImage(): Plugin {
  return {
    name: "dopusk-site-og-image",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "og.png",
        source: readFileSync(resolve(repoRoot, OG_IMAGE.source)),
      });
    },
  };
}

export default defineConfig({
  plugins: [pages(), tailwindcss(), systemDark(), ogImage()],
  build: {
    // Inlined assets would become data: URLs, which the page's CSP does not allow.
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: {
        en: resolve(siteDir, "index.html"),
        ru: resolve(siteDir, "ru/index.html"),
        notFound: resolve(siteDir, "404.html"),
      },
    },
  },
});
