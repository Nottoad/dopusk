import { createServer } from "node:net";
import { createMeResponse } from "@dopusk/contract/testing";
import { chromium, expect, type Locator } from "@playwright/test";

async function checkSummaryGeometry(summary: Locator, width: number, context: string) {
  const { actualWidth, actualHeight, rowWidth } = await summary.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      actualWidth: box.width,
      actualHeight: box.height,
      rowWidth: element.parentElement?.clientWidth,
    };
  });
  const expectedWidth = width >= 1024 ? 360 : rowWidth;
  const expectedHeight = width < 768 ? 99 : width < 1024 ? 107 : 106;
  expect(actualWidth, `${context} summary width`).toBe(expectedWidth);
  expect(actualHeight, `${context} summary height`).toBe(expectedHeight);
  return `${actualWidth}×${actualHeight}`;
}

const reservation = createServer();
await new Promise<void>((resolve) => reservation.listen(0, "127.0.0.1", resolve));
const address = reservation.address();
if (!address || typeof address === "string") throw new Error("Could not reserve a port");
const port = String(address.port);
await new Promise<void>((resolve, reject) =>
  reservation.close((error) => (error ? reject(error) : resolve())),
);
const origin = `http://127.0.0.1:${port}`;
const server = Bun.spawn(
  [
    "env",
    "VITE_USE_MOCKS=false",
    "node",
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    port,
    "--strictPort",
  ],
  { cwd: "apps/web", stdout: "ignore", stderr: "inherit" },
);

try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (server.exitCode !== null) break;
    ready = await fetch(origin, { signal: AbortSignal.timeout(1000) })
      .then((response) => response.ok)
      .catch(() => false);
    if (ready) break;
    await Bun.sleep(200);
  }
  if (!ready) throw new Error("Dev server did not start");

  const browser = await chromium.launch();
  try {
    for (const locale of ["en", "ru"] as const) {
      for (const theme of ["light", "dark"] as const) {
        const page = await browser.newPage({ locale });
        await page.route("**/api/**", (route) =>
          route.fulfill({ status: 404, json: { code: "not_found", message: "Not found" } }),
        );
        await page.route("**/api/me", (route) =>
          route.fulfill({ json: createMeResponse({ role: "user", owns: [], locale, theme }) }),
        );
        for (const width of [1440, 1100, 900, 390, 320]) {
          const context = `${locale} ${theme} ${width}`;
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`${origin}/__kit`);
          const mainSummary = page.locator(".page-head .summary").first();
          await expect(mainSummary).toBeVisible({ timeout: 15_000 });
          await expect(page.locator("html")).toHaveAttribute("lang", locale);
          await expect(page.locator(".dk[data-theme]")).toHaveAttribute("data-theme", theme);
          await page.evaluate(async () => {
            await document.fonts.ready;
          });
          const size = await checkSummaryGeometry(mainSummary, width, context);

          const examples = page.locator("[data-summary-examples]");
          const summaries = examples.locator(".summary");
          await expect(summaries).toHaveCount(5);
          for (const summary of await summaries.all()) {
            await checkSummaryGeometry(summary, width, context);
          }
          const heights = await examples
            .locator(".ph-main")
            .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
          expect(new Set(heights).size, `${context} example row heights`).toBe(1);
          await expect(summaries.first()).toHaveAttribute("aria-busy", "true");
          const unavailable = summaries.last();
          await expect(unavailable).toHaveText("");
          const unavailableAria = await unavailable.evaluate((element) => ({
            hidden: element.getAttribute("aria-hidden"),
            label: element.getAttribute("aria-label"),
          }));
          expect(unavailableAria, `${context} unavailable summary accessibility`).toEqual({
            hidden: "true",
            label: null,
          });

          const legend = examples.locator(".sleg");
          await expect(legend.locator(":scope > span")).toHaveCount(6);
          const parts = (await legend.locator(":scope > span").allTextContents()).map((part) =>
            part.trim(),
          );
          await expect(legend).toHaveAttribute("title", parts.join(", "));
          await expect(legend).toHaveCSS("white-space", "nowrap");
          await expect(legend).toHaveCSS("text-overflow", "ellipsis");
          if (width === 320) {
            const clipped = await legend.evaluate(
              (element) => element.scrollWidth > element.clientWidth,
            );
            expect(clipped, `${context} long legend clips`).toBe(true);
          }

          const skeleton = page.locator(".page-head[aria-busy=true]");
          await checkSummaryGeometry(skeleton.locator(".summary"), width, context);
          await expect(skeleton.locator(".ph-tabs")).toHaveCSS("height", "44px");
          await expect(skeleton.locator(".ph-acts .sk")).toHaveCSS(
            "height",
            width < 768 ? "44px" : "36px",
          );
          if (width < 1024) {
            await expect(skeleton.locator(".ph-acts")).toHaveCSS("padding-left", "16px");
          }
          console.log(`${context}: summary ${size}, example row ${heights[0]}`);
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
  await server.exited;
}
