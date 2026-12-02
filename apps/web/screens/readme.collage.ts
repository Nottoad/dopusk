import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createTranslator } from "@dopusk/i18n";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  apiJson,
  prepareStand,
  REPO_ROOT,
  type StandFixture,
  type StandView,
  signInInBrowser,
  waitForPageSettled,
} from "./support";

const OUT_DIR = resolve(REPO_ROOT, "docs/screens/readme");
const TOKENS_CSS = resolve(REPO_ROOT, "packages/ui/src/styles/tokens.css");
const THEMES = ["light", "dark"] as const;
const CANVAS = { width: 1800, height: 1100 };
const MAX_PNG_BYTES = 512_000;

const t = createTranslator("en");

// Source shots are taken at 1440x780 with 2x pixel density; the collage scales them down.
const SHOT_ASPECT = 780 / 1440;
const WINDOWS = {
  catalog: { left: 40, top: 115, width: 860 },
  drift: { left: 930, top: 145, width: 830 },
  request: { left: 310, top: 345, width: 1180 },
} as const;
type WindowName = keyof typeof WINDOWS;

interface AdminUsersResponse {
  items: Array<{ id: string; email: string; role: string }>;
}

async function ensureSecondAdmin(adminPage: Page): Promise<void> {
  const users = await apiJson<AdminUsersResponse>(adminPage, "GET", "/api/admin/users?q=carol");
  const carol = users.items.find((user) => user.email.startsWith("carol@"));
  if (!carol) {
    throw new Error("Expected carol among the stand users");
  }
  if (carol.role !== "admin") {
    await apiJson(adminPage, "POST", `/api/admin/users/${carol.id}/grant-admin`);
  }
}

async function shoot(page: Page, path: string): Promise<Buffer> {
  await page.goto(path);
  await expect(page.locator("h1")).toBeVisible();
  await waitForPageSettled(page);
  await page.mouse.move(0, 0);
  return page.screenshot();
}

async function shootCatalogWithCart(page: Page): Promise<Buffer> {
  await page.goto("/catalog");
  await expect(page.getByRole("heading", { name: t("catalog.title") })).toBeVisible();
  const opsRow = page
    .locator("tbody tr")
    .filter({ has: page.getByText("Keycloak · ops-team", { exact: true }) });
  await expect(opsRow).toBeVisible();
  const requestBtn = opsRow.getByRole("button", { name: t("common.request") });
  if (await requestBtn.isVisible()) {
    await requestBtn.click();
  }
  await page.goto("/catalog?panel=cart");
  await expect(page.getByRole("button", { name: t("cart.nextStep") })).toBeVisible();
  await waitForPageSettled(page);
  await page.mouse.move(0, 0);
  return page.screenshot();
}

function collageHtml(theme: (typeof THEMES)[number], shots: Record<WindowName, Buffer>): string {
  const windows = (Object.keys(WINDOWS) as WindowName[])
    .map((name) => {
      const { left, top, width } = WINDOWS[name];
      const height = Math.round(width * SHOT_ASPECT);
      const src = `data:image/png;base64,${shots[name].toString("base64")}`;
      return `<img class="win" alt="" src="${src}" style="left:${left}px;top:${top}px;width:${width}px;height:${height}px">`;
    })
    .join("\n");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
${readFileSync(TOKENS_CSS, "utf8").replace(/^@import\s+[^;]+;\s*$/gm, "")}
html, body { margin: 0; }
.canvas { position: relative; width: ${CANVAS.width}px; height: ${CANVAS.height}px; overflow: hidden; background: linear-gradient(160deg, var(--sunken), var(--bg)); }
.win { position: absolute; display: block; border-radius: 12px; box-shadow: 0 0 0 1px var(--line), var(--sh-modal); }
</style>
</head>
<body>
<div class="dk${theme === "dark" ? " dark" : ""} canvas">
${windows}
</div>
</body>
</html>`;
}

async function renderCollage(
  browser: Browser,
  theme: (typeof THEMES)[number],
  shots: Record<WindowName, Buffer>,
): Promise<Buffer> {
  const context = await browser.newContext({ viewport: CANVAS, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    await page.setContent(collageHtml(theme, shots), { waitUntil: "load" });
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    return await page.screenshot({ type: "png" });
  } finally {
    await context.close();
  }
}

test("build the README collage in the light and dark themes", async ({ browser }) => {
  test.setTimeout(300_000);
  mkdirSync(OUT_DIR, { recursive: true });

  let stand: StandFixture | undefined;

  for (const theme of THEMES) {
    const view: StandView = { locale: "en", theme };
    const employeeContext = await browser.newContext();
    const adminContext = await browser.newContext();

    try {
      const employeePage = await employeeContext.newPage();
      const adminPage = await adminContext.newPage();

      await signInInBrowser(employeePage, "alice", view);
      await signInInBrowser(adminPage, "dopusk-admin", view);

      stand ??= await prepareStand(browser, { employeePage, adminPage }, view, {
        aliceJustification: "Access to develop and maintain the team's services",
        bobJustification: "Access to the test environment to verify the release",
      });
      // The single-administrator banner would sit on every admin page of the collage.
      await ensureSecondAdmin(adminPage);

      const shots: Record<WindowName, Buffer> = {
        request: await shoot(adminPage, `/requests/${stand.pendingRequestId}`),
        catalog: await shootCatalogWithCart(employeePage),
        drift: await shoot(adminPage, "/drift"),
      };

      const png = await renderCollage(browser, theme, shots);
      const file = resolve(OUT_DIR, `hero-${theme}.png`);
      writeFileSync(file, png);
      expect(statSync(file).size).toBeLessThanOrEqual(MAX_PNG_BYTES);
    } finally {
      await employeeContext.close();
      await adminContext.close();
    }
  }
});
