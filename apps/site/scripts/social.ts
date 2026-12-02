import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { type Card, renderCard } from "../social/card.ts";
import { en } from "../src/messages/en.ts";
import { ru } from "../src/messages/ru.ts";

const siteDir = resolve(import.meta.dir, "..");

/** GitHub's social preview size, and the Open Graph size the site links to. */
const outputs: { path: string; card: Card }[] = [
  { path: "social/github.png", card: { width: 1280, height: 640, messages: en } },
  { path: "public/og.png", card: { width: 1200, height: 630, messages: en } },
  { path: "public/og-ru.png", card: { width: 1200, height: 630, messages: ru } },
];

const browser = await chromium.launch();
try {
  for (const { path, card } of outputs) {
    const page = await browser.newPage({
      viewport: { width: card.width, height: card.height },
      deviceScaleFactor: 1,
    });
    // Everything the card needs is inlined; any request would make the picture depend on the network.
    await page.route("**/*", (route) => route.abort());
    await page.setContent(renderCard(card), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(siteDir, path) });
    await page.close();
    console.log(`social: ${path} ${card.width}x${card.height}`);
  }
} finally {
  await browser.close();
}
