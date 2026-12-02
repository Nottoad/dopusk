import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ALLOWED_ARBITRARY_TW = new Set<string>();
const ALLOWED_SPACING_SCALE = new Set([0, 4, 8, 12, 16, 24, 32, 48]);

const ARBITRARY_TW_TOKEN_RE =
  /(?:^|[\s"'`])((?:[a-z0-9-]+:)*(?:[a-z][a-z0-9-]*-\[[^\]]+\]|\[[a-z-]+:[^\]]+\]))(?=$|[\s"'`])/g;

const RAW_COLOR_RE =
  /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\b(?:rgba?|hsla?|oklch|oklab)\s*\(/i;

const RAW_TW_PALETTE_RE =
  /(?:^|[\s"'`])(?:[a-z0-9-]+:)*(?:bg|text|border|outline|ring|fill|stroke|shadow|accent|caret|decoration|divide|from|via|to)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|white|black)(?:\/\d+)?(?=$|[\s"'`])/;

const NAMED_COLOR_LIST =
  "white|black|red|blue|green|yellow|orange|purple|pink|gray|grey|silver|navy|teal|aqua|maroon|olive|lime|fuchsia";

const CSS_RAW_SIZE_RE = /\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|vmin|vmax|pt)\b/i;
const CSS_NAMED_COLOR_RE = new RegExp(
  `\\b(?:color|background|background-color|border-color|outline-color|fill|stroke)\\s*:\\s*(?:${NAMED_COLOR_LIST})\\b`,
  "i",
);

const STYLE_RAW_SIZE_STR_RE =
  /["'`][^"'`]*\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|vmin|vmax|pt)\b[^"'`]*["'`]/gi;
const STYLE_NAMED_COLOR_RE = new RegExp(
  `\\b(?:color|background|backgroundColor|borderColor|outlineColor|fill|stroke)\\s*:\\s*["'\`](?:${NAMED_COLOR_LIST})["'\`]`,
  "gi",
);
const STYLE_SPACING_NUM_RE =
  /\b(gap|rowGap|columnGap|padding|paddingTop|paddingRight|paddingBottom|paddingLeft|paddingInline|paddingBlock|margin|marginTop|marginRight|marginBottom|marginLeft|marginInline|marginBlock)\s*:\s*(-?\d+(?:\.\d+)?)\b/g;
const STYLE_DIM_NUM_RE =
  /\b(width|minWidth|maxWidth|height|minHeight|maxHeight|fontSize|lineHeight|borderRadius|borderWidth|borderTopWidth|borderRightWidth|borderBottomWidth|borderLeftWidth|top|right|bottom|left|inset|flexBasis|outlineWidth|outlineOffset|letterSpacing)\s*:\s*(-?\d+(?:\.\d+)?)\b/g;

function collectFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    if (entry === "node_modules" || entry === "dist" || entry === "coverage") continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      files.push(...collectFiles(full));
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx") || entry.endsWith(".css")) &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx") &&
      entry !== "routeTree.gen.ts"
    ) {
      files.push(full);
    }
  }
  return files;
}

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function collectInlineStyleBlocks(source: string): Array<{ start: number; body: string }> {
  const blocks: Array<{ start: number; body: string }> = [];
  const markerRe = /\bstyle\s*=\s*\{\{/g;
  for (const match of source.matchAll(markerRe)) {
    const openStart = (match.index ?? 0) + match[0].length;
    let depth = 2;
    let quote: string | null = null;
    let i = openStart;
    while (i < source.length && depth > 0) {
      const ch = source[i] ?? "";
      if (quote) {
        if (ch === "\\") {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch;
      } else if (ch === "{") {
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          blocks.push({ start: openStart, body: source.slice(openStart, i - 1) });
          break;
        }
      }
      i += 1;
    }
  }
  return blocks;
}

export function checkWebTokensSource(source: string, relPath: string): string[] {
  const errors: string[] = [];
  const lines = source.split(/\r?\n/);
  const isCss = relPath.endsWith(".css");

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx] ?? "";
    const lineNo = idx + 1;
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
      continue;
    }

    if (!isCss) {
      for (const match of line.matchAll(ARBITRARY_TW_TOKEN_RE)) {
        const token = match[1];
        if (token && !ALLOWED_ARBITRARY_TW.has(token)) {
          errors.push(`${relPath}:${lineNo}: arbitrary Tailwind value [...] is forbidden`);
          break;
        }
      }
      if (RAW_TW_PALETTE_RE.test(line)) {
        errors.push(`${relPath}:${lineNo}: raw Tailwind palette color outside tokens is forbidden`);
      }
    } else {
      if (CSS_RAW_SIZE_RE.test(line)) {
        errors.push(`${relPath}:${lineNo}: raw CSS size literal outside tokens is forbidden`);
      }
      if (CSS_NAMED_COLOR_RE.test(line)) {
        errors.push(`${relPath}:${lineNo}: raw color literal outside tokens is forbidden`);
      }
    }

    // Allow data:image/png;base64 data URIs on lines without color literals
    if (!line.includes("data:image/") && RAW_COLOR_RE.test(line)) {
      errors.push(`${relPath}:${lineNo}: raw color literal outside tokens is forbidden`);
    }
  }

  if (!isCss) {
    for (const block of collectInlineStyleBlocks(source)) {
      for (const m of block.body.matchAll(STYLE_RAW_SIZE_STR_RE)) {
        const lineNo = lineNumberAt(source, block.start + (m.index ?? 0));
        errors.push(`${relPath}:${lineNo}: raw size literal in inline style is forbidden`);
      }
      for (const m of block.body.matchAll(STYLE_NAMED_COLOR_RE)) {
        const lineNo = lineNumberAt(source, block.start + (m.index ?? 0));
        errors.push(`${relPath}:${lineNo}: raw color literal in inline style is forbidden`);
      }
      for (const m of block.body.matchAll(STYLE_SPACING_NUM_RE)) {
        const prop = m[1];
        const rawNum = m[2];
        if (!prop || rawNum === undefined) continue;
        if (!ALLOWED_SPACING_SCALE.has(Number(rawNum))) {
          const lineNo = lineNumberAt(source, block.start + (m.index ?? 0));
          errors.push(
            `${relPath}:${lineNo}: off-scale numeric size in inline style (${prop}: ${rawNum}) is forbidden`,
          );
        }
      }
      for (const m of block.body.matchAll(STYLE_DIM_NUM_RE)) {
        const prop = m[1];
        const rawNum = m[2];
        if (!prop || rawNum === undefined) continue;
        if (Number(rawNum) !== 0) {
          const lineNo = lineNumberAt(source, block.start + (m.index ?? 0));
          errors.push(
            `${relPath}:${lineNo}: raw numeric size in inline style (${prop}: ${rawNum}) is forbidden`,
          );
        }
      }
    }
  }

  return errors;
}

export function runTokenLint(
  rootDir: string = resolve(dirname(fileURLToPath(import.meta.url)), "../../.."),
): string[] {
  const dirs = [join(rootDir, "apps", "web", "src"), join(rootDir, "packages", "ui", "src")];
  const ignoredRel = new Set([
    "packages/ui/src/styles/tokens.css",
    "packages/ui/src/art/dopusk-art.ts",
  ]);
  const errors: string[] = [];

  for (const dir of dirs) {
    for (const file of collectFiles(dir)) {
      const rel = relative(rootDir, file).replaceAll("\\", "/");
      // Same exemption as tokens.css: component classes carry the design system's raw sizes.
      if (ignoredRel.has(rel) || rel.startsWith("packages/ui/src/styles/components/")) continue;
      const content = readFileSync(file, "utf8");
      errors.push(...checkWebTokensSource(content, rel));
    }
  }

  return errors;
}

if (import.meta.main) {
  const errors = runTokenLint();
  if (errors.length > 0) {
    for (const err of errors) {
      console.error(err);
    }
    process.exit(1);
  }
}
