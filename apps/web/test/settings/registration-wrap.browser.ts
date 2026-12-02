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
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "ru-RU" });
    await page.addInitScript(() => window.sessionStorage.setItem("dopusk.mockLocale", "ru"));

    await page.goto(`${origin}/admin/settings`);
    const value = page.getByText("По приглашению и по домену почты", { exact: true });
    await expect(value).toBeVisible();
    const fits = await value.evaluate(
      (element) =>
        element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight,
    );
    expect(fits).toBe(true);
    console.log("The Russian registration value fits at 1440");
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
  await server.exited;
}
