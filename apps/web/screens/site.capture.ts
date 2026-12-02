import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createTranslator, type Locale } from "@dopusk/i18n";
import { expect, type Page, test } from "@playwright/test";
import {
  apiJson,
  prepareStand,
  REPO_ROOT,
  type StandFixture,
  type StandView,
  signInInBrowser,
  waitForPageSettled,
} from "./support";

const OUT_ROOT = resolve(REPO_ROOT, "apps/site/public/screens");
const LOCALES: readonly Locale[] = ["en", "ru"];
const THEMES = ["light", "dark"] as const;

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

async function capture(page: Page, outDir: string, filename: string): Promise<void> {
  await waitForPageSettled(page);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: resolve(outDir, filename),
    fullPage: true,
  });
}

test("capture localized light and dark landing screenshots", async ({ browser }) => {
  test.setTimeout(360_000);

  let stand: StandFixture | undefined;

  for (const locale of LOCALES) {
    const t = createTranslator(locale);
    const browserLocale = locale === "ru" ? "ru-RU" : "en-US";

    for (const theme of THEMES) {
      const view: StandView = { locale, theme };
      const outDir = resolve(OUT_ROOT, locale, theme);
      mkdirSync(outDir, { recursive: true });

      const employeeContext = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: browserLocale,
        colorScheme: theme,
      });
      const adminContext = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: browserLocale,
        colorScheme: theme,
      });

      try {
        const employeePage = await employeeContext.newPage();
        const adminPage = await adminContext.newPage();

        await signInInBrowser(employeePage, "alice", view);
        await signInInBrowser(adminPage, "dopusk-admin", view);

        if (!stand) {
          stand = await prepareStand(browser, { employeePage, adminPage }, view, {
            aliceJustification: "Access to develop and maintain the team's services",
            bobJustification: "Access to the test environment to verify the release",
          });
          // Ensure a second admin so the single-admin warning banner stays off admin pages.
          await ensureSecondAdmin(adminPage);
        }

        // 1. Access catalog without the cart panel, so the frame reads at thumbnail size
        await employeePage.goto("/catalog");
        await expect(employeePage.getByRole("heading", { name: t("catalog.title") })).toBeVisible();
        await expect(
          employeePage.getByText("Keycloak · ops-team", { exact: true }).first(),
        ).toBeVisible();
        await capture(employeePage, outDir, "catalog.png");

        // 2. My access (active grants + expiry bars)
        await employeePage.goto("/");
        await expect(
          employeePage.getByRole("heading", { name: t("myAccess.title") }),
        ).toBeVisible();
        await capture(employeePage, outDir, "my-access.png");

        // 3. Access / resource card
        await employeePage.goto(`/catalog/${stand.devTeam.id}`);
        await expect(employeePage.locator("h1")).toBeVisible();
        await capture(employeePage, outDir, "resource.png");

        // 4. Approval queue
        await adminPage.goto("/approvals");
        await expect(adminPage.getByRole("heading", { name: t("nav.approvals") })).toBeVisible();
        await capture(adminPage, outDir, "approvals.png");

        // 5. Request detail (items, approval actions, progress, activity)
        await adminPage.goto(`/requests/${stand.pendingRequestId}`);
        await expect(adminPage.locator("h1")).toBeVisible();
        await capture(adminPage, outDir, "request.png");

        // 6. Person card as admin (active access + expiry + offboarding action)
        await adminPage.goto(`/people/${stand.aliceMe.person.id}`);
        await expect(
          adminPage.getByRole("button", { name: t("offboarding.action.start") }),
        ).toBeVisible();
        await capture(adminPage, outDir, "person.png");

        // 7. Reconciliation / drift
        await adminPage.goto("/drift");
        await expect(adminPage.getByRole("heading", { name: t("drift.title") })).toBeVisible();
        await capture(adminPage, outDir, "drift.png");

        // 8. Audit log
        await adminPage.goto("/audit");
        await expect(adminPage.getByRole("heading", { name: t("audit.title") })).toBeVisible();
        await capture(adminPage, outDir, "audit.png");

        // 9. Initial setup wizard: summary of the four steps
        await adminPage.goto("/admin/setup?step=summary");
        await expect(adminPage.getByRole("heading", { name: t("setup.title") })).toBeVisible();
        await expect(
          adminPage.getByRole("heading", { name: t("setup.summary.title") }),
        ).toBeVisible();
        await capture(adminPage, outDir, "setup.png");
      } finally {
        await employeeContext.close();
        await adminContext.close();
      }
    }
  }
});
