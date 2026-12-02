import { createServer } from "node:net";
import { chromium, expect, type Locator, type Page } from "@playwright/test";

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
  ["bun", "run", "dev", "--host", "127.0.0.1", "--port", port, "--strictPort"],
  { cwd: "apps/web", stdout: "ignore", stderr: "ignore" },
);

async function checkHint(page: Page, hint: Locator) {
  const id = await hint.getAttribute("aria-describedby");
  if (!id) throw new Error("Missing tooltip description");
  const tooltip = page.locator(`[id="${id}"]`);
  await hint.hover();
  await expect(tooltip).toBeVisible();
  await page.mouse.move(0, 0);
  await hint.focus();
  await expect(tooltip).toBeVisible();
  await hint.blur();
  await hint.tap();
  await expect(tooltip).toBeVisible();
  const box = await tooltip.boundingBox();
  if (!box) throw new Error("Missing tooltip bounds");
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  for (const x of [box.x + 2, box.x + box.width / 2, box.x + box.width - 2]) {
    expect(
      await tooltip.evaluate((element, point) => {
        const bounds = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(point, bounds.y + bounds.height / 2));
      }, x),
    ).toBe(true);
  }
  await hint.press("Escape");
  await expect(tooltip).toBeHidden();
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      ready = (await fetch(origin)).ok;
      if (ready) break;
    } catch {
      await Bun.sleep(200);
    }
  }
  if (!ready) throw new Error("Dev server did not start");
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(`${origin}/approvals`);
    const approvalHint = page
      .getByRole("button", { name: /You cannot approve your own request/ })
      .first();
    await expect(approvalHint).toBeVisible();
    await checkHint(page, approvalHint);
    await page.goto(`${origin}/drift`);
    const driftRow = page.getByRole("row").filter({ hasText: "Release Approver" }).first();
    await expect(driftRow).toBeVisible();
    expect(await driftRow.getByRole("button", { name: "another admin decides" }).count()).toBe(1);
    await expect(driftRow.getByRole("button", { name: "Accept" })).toBeDisabled();
    await checkHint(page, driftRow.getByRole("button", { name: "another admin decides" }));
    console.log("Approval and reconciliation hints: hover, focus and touch passed");
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
  await server.exited;
}
