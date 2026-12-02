import { createServer } from "node:net";
import { chromium, expect } from "@playwright/test";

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
  {
    cwd: "apps/web",
    stdout: "ignore",
    stderr: "ignore",
  },
);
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
    const page = await browser.newPage({ viewport: { width: 1700, height: 900 } });
    page.setDefaultTimeout(8000);
    await page.goto(`${origin}/admin/users`);
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const blockedRow = page.getByRole("row").filter({ hasText: "Pavel Zaitsev" });
      const status = blockedRow.getByText("Sign-in blocked");
      const action = blockedRow.getByRole("button", { name: "Unblock" });
      await expect(status).toBeVisible();
      await expect(action).toBeVisible();
      for (const neighbor of [blockedRow.locator('td[data-label="Last sign-in"]'), action]) {
        if (!(await neighbor.isVisible())) continue;
        const statusBox = await status.boundingBox();
        const neighborBox = await neighbor.boundingBox();
        if (!statusBox || !neighborBox) throw new Error("Missing status or neighboring bounds");
        expect(statusBox.x + statusBox.width).toBeLessThanOrEqual(neighborBox.x);
      }
    }
    await page.setViewportSize({ width: 1700, height: 900 });
    const scroll = page.locator(".tbl-scroll").first();
    const row = scroll.locator("tbody tr:not(.grp-row)").first();
    await expect(row.locator("td.col-main")).toBeVisible();
    const lowCell = row.locator('td[data-label="Last sign-in"]');
    const medCell = row.locator('td[data-label="Role"]');
    const lowMeta = row.locator(".tbl-meta-low");
    const medMeta = row.locator(".tbl-meta-med:not(.tbl-meta-low)");
    await scroll.evaluate((element) => {
      (element as HTMLElement).style.width = "1200px";
    });
    await expect(lowCell).toBeVisible();
    await expect(medCell).toBeVisible();
    await expect(lowMeta).toBeHidden();
    await scroll.evaluate((element) => {
      (element as HTMLElement).style.width = "900px";
    });
    await expect(lowCell).toBeHidden();
    await expect(medCell).toBeVisible();
    await expect(lowMeta).toBeVisible();
    await scroll.evaluate((element) => {
      (element as HTMLElement).style.width = "700px";
    });
    await expect(medCell).toBeHidden();
    await expect(medMeta).toBeVisible();
    await expect(lowMeta).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await scroll.evaluate((element) => {
      (element as HTMLElement).style.width = "";
    });
    await expect(lowCell).toBeHidden();
    await expect(medCell).toBeHidden();
    await expect(medMeta).toBeVisible();
    await page.goto(`${origin}/catalog`);
    const catalogRow = page
      .getByRole("row")
      .filter({ has: page.getByRole("link", { name: "Grafana Editor" }) });
    await expect(catalogRow.locator('td[data-label="Owners"]')).toBeVisible();
    await expect(catalogRow.locator('td[data-label="Duration"]')).toBeVisible();
    await expect(catalogRow.locator('td[data-label="Holders"]')).toBeHidden();
    console.log("Container widths 1200/900/700 and mobile: passed");
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
  await server.exited;
}
