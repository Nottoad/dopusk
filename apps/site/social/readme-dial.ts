import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { heroArt } from "@dopusk/ui/art";
import { en } from "../src/messages/en.ts";
import { ru } from "../src/messages/ru.ts";
import type { Messages } from "../src/messages/types.ts";

const repoRoot = resolve(import.meta.dir, "../../..");

/** The card of `.site-art-stage`: 18px padding around the 648x388 dial. */
const PAD = 18;
const WIDTH = 648 + PAD * 2;
const HEIGHT = 388 + PAD * 2;

/** The theme palettes live only in tokens.css: `.dk` is the light one, `.dk.dark` the dark one. */
const PALETTE = {
  light: /\.dk\s*\{([^}]*)\}/,
  dark: /\.dk\.dark\s*\{([^}]*)\}/,
} as const;

function read(repoPath: string): string {
  return readFileSync(resolve(repoRoot, repoPath), "utf8");
}

/** The part of `css` from `start` up to and including the brace that closes the block opened there. */
export function blockAt(css: string, start: number): string {
  let depth = 0;
  for (let i = css.indexOf("{", start); i >= 0 && i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error("site.css: unbalanced braces");
}

/** The one motion block of site.css that moves the dial. */
function heroMotion(css: string): string {
  const at = "@media (prefers-reduced-motion: no-preference)";
  for (let i = css.indexOf(at); i >= 0; i = css.indexOf(at, i + at.length)) {
    const block = blockAt(css, i);
    if (block.includes("@keyframes hero-hand")) return block;
  }
  throw new Error("site.css: the hero dial motion block was not found");
}

function token(css: string, block: RegExp, name: string): string {
  const value = css.match(block)?.[1]?.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1];
  if (!value) throw new Error(`tokens.css: --${name} was not found`);
  return value.trim();
}

const minify = (css: string) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}:;,])\s*/g, "$1")
    .trim();

const escAttr = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** The pictures README.md and README.ru.md embed: every locale in both themes. */
export function readmeDials(): { file: string; svg: string }[] {
  const tokens = read("packages/ui/src/styles/tokens.css");
  const font = token(tokens, PALETTE.light, "fs");
  // README shows the dial through <img>: no page stylesheet reaches it, so its own keyframes travel inside the file.
  const motion = minify(heroMotion(read("packages/ui/src/styles/components/site.css")));
  const dial = (theme: "light" | "dark", m: Messages): string => {
    const style = `.hero-station-label{font:500 14px ${font}}${motion}`;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escAttr(m.hero.artLabel)}" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" fill="none">` +
      `<style>${style}</style>` +
      `<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" rx="16" fill="${token(tokens, PALETTE[theme], "card")}" stroke="${token(tokens, PALETTE[theme], "line")}"></rect>` +
      `<g transform="translate(${PAD} ${PAD})">${heroArt({ theme, stations: m.hero.stations })}</g>` +
      "</svg>\n"
    );
  };
  return [en, ru].flatMap((m) =>
    (["light", "dark"] as const).map((theme) => ({
      file: `dial-${m.locale}-${theme}.svg`,
      svg: dial(theme, m),
    })),
  );
}

if (import.meta.main) {
  const outDir = resolve(repoRoot, "docs/screens/readme");
  mkdirSync(outDir, { recursive: true });
  for (const { file, svg } of readmeDials()) {
    writeFileSync(resolve(outDir, file), svg);
    console.log(`docs/screens/readme/${file}  ${Buffer.byteLength(svg)} B`);
  }
}
