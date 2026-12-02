import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Messages } from "../src/messages/types.ts";

/** A link preview: logo, the hero title and a fragment of the localized request screen. */
export interface Card {
  width: number;
  height: number;
  messages: Messages;
}

const repoRoot = resolve(import.meta.dir, "../../..");

/** The request screen from its main column down; the crop ends in the gap before the side card. */
const SHOT = { file: "request.png", width: 1440, left: 256, right: 1080, top: 56 };

function read(repoPath: string): Buffer {
  return readFileSync(resolve(repoRoot, repoPath));
}

function dataUrl(repoPath: string, type: string): string {
  return `data:${type};base64,${read(repoPath).toString("base64")}`;
}

function esc(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** The dark theme: `.dk` carries the font stacks, `.dk.dark` the colors. */
function darkPalette(): string {
  const css = read("packages/ui/src/styles/tokens.css").toString("utf8");
  return [".dk", ".dk.dark"]
    .map((selector) => {
      const block = css.match(
        new RegExp(`${selector.replaceAll(".", "\\.")}\\s*\\{([^}]*)\\}`),
      )?.[1];
      if (!block) throw new Error(`tokens.css: the ${selector} block was not found`);
      return `${selector}{${block}}`;
    })
    .join("");
}

function font(family: string, weight: number, file: string): string {
  const src = dataUrl(`packages/ui/fonts/${file}`, "font/woff2");
  return `@font-face{font-family:"${family}";font-weight:${weight};src:url(${src}) format("woff2")}`;
}

export function renderCard({ width, height, messages: m }: Card): string {
  const wordmark = read("docs/design/logo/wordmark-dark.svg")
    .toString("utf8")
    .replace(' width="71" height="24"', ' class="wordmark"');
  const shot = dataUrl(`apps/site/public/screens/${m.locale}/dark/${SHOT.file}`, "image/png");
  const steps = m.hero.stations
    .map((s, i) => `<span class="step">${i > 0 ? "<i>→</i>" : ""}${esc(s)}</span>`)
    .join("");
  // The Russian title is longer and needs a smaller size to fit the column.
  const titleSize = m.hero.title.length > 36 ? 50 : 60;
  const shotLeft = Math.round(width / 2);
  const scale = (width - shotLeft) / (SHOT.right - SHOT.left);
  return `<!doctype html>
<html lang="${m.locale}" class="dk dark">
<head>
<meta charset="utf-8">
<style>
${font("IBM Plex Sans", 400, "IBMPlexSans-Regular.woff2")}
${font("IBM Plex Sans", 600, "IBMPlexSans-SemiBold.woff2")}
${font("IBM Plex Mono", 500, "IBMPlexMono-Medium.woff2")}
${darkPalette()}
html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; }
body { position: relative; background: var(--bg); color: var(--ink); font-family: var(--fs); }
.copy { position: absolute; left: 72px; top: 0; bottom: 0; width: ${shotLeft - 120}px; display: flex; flex-direction: column; justify-content: center; gap: 26px; }
.wordmark { display: block; align-self: flex-start; height: 48px; width: auto; }
.pill { align-self: flex-start; padding: 6px 14px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); font-family: var(--fm); font-size: 18px; line-height: 24px; font-weight: 500; color: var(--ink2); }
h1 { margin: 0; font-size: ${titleSize}px; line-height: 1.1; font-weight: 600; letter-spacing: -0.025em; text-wrap: balance; }
.steps { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 20px; line-height: 28px; color: var(--ink2); }
.step { white-space: nowrap; }
.step i { margin-right: 10px; font-style: normal; color: var(--accent); }
.shot { position: absolute; left: ${shotLeft}px; top: ${Math.round(height * 0.16)}px; right: -40px; bottom: -40px; overflow: hidden; border: 1px solid var(--line); border-radius: 16px; background: var(--card); box-shadow: var(--sh-modal); }
.shot img { display: block; width: ${SHOT.width * scale}px; margin: ${-SHOT.top * scale}px 0 0 ${-SHOT.left * scale}px; }
</style>
</head>
<body>
<div class="copy">
${wordmark}
<span class="pill">${esc(m.hero.eyebrow)}</span>
<h1>${esc(m.hero.title)}</h1>
<div class="steps">${steps}</div>
</div>
<div class="shot"><img src="${shot}" alt=""></div>
</body>
</html>`;
}
