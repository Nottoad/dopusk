import { createServer } from "node:net";
import {
  createAdminCatalogItem,
  createAdminSettingsResponse,
  createApprovalsListResponse,
  createMeResponse,
  createSetupCompletion,
  createSetupState,
} from "@dopusk/contract/testing";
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
  [
    "env",
    "VITE_USE_MOCKS=false",
    "bun",
    "run",
    "dev",
    "--host",
    "127.0.0.1",
    "--port",
    port,
    "--strictPort",
  ],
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
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "ru-RU" });
    const item = createAdminCatalogItem({
      name: "Dev Team Backend",
      code: "dev-team-backend-developer",
      externalObject: "/dev-team/backend",
    });
    await page.route("**/api/**", (route) =>
      route.fulfill({ status: 404, json: { code: "not_found", message: "Not found" } }),
    );
    await page.route("**/api/me", (route) =>
      route.fulfill({ json: createMeResponse({ role: "admin", locale: "ru" }) }),
    );
    await page.route(
      (url) => url.pathname === "/api/approvals",
      (route) => route.fulfill({ json: createApprovalsListResponse({ items: [] }) }),
    );
    await page.route("**/api/admin/setup", (route) =>
      route.fulfill({
        json: { ...createSetupState({ openSteps: 0 }), ...createSetupCompletion() },
      }),
    );
    await page.route("**/api/admin/settings", (route) =>
      route.fulfill({ json: createAdminSettingsResponse() }),
    );
    await page.route(
      (url) => url.pathname === "/api/admin/catalog",
      (route) => route.fulfill({ json: { items: [item], nextCursor: null } }),
    );
    await page.route("**/api/admin/systems", (route) => route.fulfill({ json: { items: [] } }));

    await page.goto(`${origin}/admin/settings`);
    const registration = page.getByText("По приглашению и по домену почты", { exact: true });
    await expect(registration).toBeVisible();
    const registrationFits = await registration.evaluate(
      (element) =>
        element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight,
    );
    expect(registrationFits, "The registration value fits at 1440").toBe(true);

    await page.goto(`${origin}/admin/catalog`);
    const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: item.name }) });
    for (const text of [`${item.system.name} · ${item.code}`, item.externalObject]) {
      const value = row.getByText(text, { exact: true }).filter({ visible: true });
      await expect(value).toBeVisible();
      const textFits = await value.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const bounds = element.getBoundingClientRect();
        const cell = element.closest("td")?.getBoundingClientRect();
        const availableWidth = Math.min(bounds.width, cell?.width ?? 0);
        return range.getBoundingClientRect().width <= availableWidth + 1;
      });
      expect(textFits, `${text} fits at 1440`).toBe(true);
    }

    console.log("Russian registration, catalog code and external path fit at 1440");
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
  await server.exited;
}
