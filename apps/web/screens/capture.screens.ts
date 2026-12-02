import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createTranslator } from "@dopusk/i18n";
import { expect, type Page, test } from "@playwright/test";
import {
  prepareStand,
  REPO_ROOT,
  type StandView,
  signInInBrowser,
  waitForPageSettled,
} from "./support";

const SCREENS_DIR = resolve(REPO_ROOT, "docs/screens");
const VIEW: StandView = { locale: "en", theme: "light" };
const t = createTranslator(VIEW.locale);

async function captureScreen(page: Page, filename: string): Promise<void> {
  await waitForPageSettled(page);
  await page.screenshot({
    path: resolve(SCREENS_DIR, filename),
    fullPage: true,
  });
}

test("capture all stand screenshots for documentation", async ({ browser }) => {
  mkdirSync(SCREENS_DIR, { recursive: true });

  // 01. Sign-in page (unauthenticated, light theme, EN)
  const loginContext = await browser.newContext();
  try {
    const loginPage = await loginContext.newPage();
    await loginPage.addInitScript(() => {
      window.localStorage.setItem("dopusk.theme", "light");
    });
    await loginPage.goto("/login");
    await expect(loginPage.getByRole("button", { name: t("auth.signInSso") })).toBeVisible();
    await captureScreen(loginPage, "01-login.png");
  } finally {
    await loginContext.close();
  }

  const employeeContext = await browser.newContext();
  const adminContext = await browser.newContext();

  try {
    const employeePage = await employeeContext.newPage();
    const adminPage = await adminContext.newPage();

    await signInInBrowser(employeePage, "alice", VIEW);
    await signInInBrowser(adminPage, "dopusk-admin", VIEW);

    const { devTeam, aliceMe, bobPerson, pendingRequestId } = await prepareStand(
      browser,
      { employeePage, adminPage },
      VIEW,
      {
        aliceJustification: "Access to develop and maintain the team's services",
        bobJustification: "Access to the test environment to verify the release",
      },
    );

    // 02. My access (/) — task 24
    await employeePage.goto("/");
    await expect(employeePage.getByRole("heading", { name: t("myAccess.title") })).toBeVisible();
    await captureScreen(employeePage, "02-my-access.png");

    // 03. Catalog + cart panel (/catalog) — task 22
    await employeePage.goto("/catalog");
    await expect(employeePage.getByRole("heading", { name: t("catalog.title") })).toBeVisible();
    const opsRow = employeePage
      .locator("tbody tr")
      .filter({ has: employeePage.getByText("Keycloak · ops-team", { exact: true }) });
    await expect(opsRow).toBeVisible();
    const requestBtn = opsRow.getByRole("button", { name: t("common.request") });
    if (await requestBtn.isVisible()) {
      await requestBtn.click();
    }
    await employeePage.goto("/catalog?panel=cart");
    await expect(employeePage.getByRole("button", { name: t("cart.nextStep") })).toBeVisible();
    await captureScreen(employeePage, "03-catalog.png");

    // 04. Request step 2 (/requests/new) — task 22
    await employeePage.getByRole("button", { name: t("cart.nextStep") }).click();
    await expect(employeePage).toHaveURL(/\/requests\/new/);
    await employeePage
      .locator("#request-justification")
      .fill("Need access to the operations environment for release on-call rotation");
    await captureScreen(employeePage, "04-request-new.png");

    // 05. Request step 3 (/requests/new/review) — task 22
    await employeePage.getByRole("button", { name: t("requestForm.reviewAction") }).click();
    await expect(employeePage).toHaveURL(/\/requests\/new\/review/);
    await expect(
      employeePage.getByRole("button", { name: t("requestForm.sendRequest") }),
    ).toBeVisible();
    await captureScreen(employeePage, "05-request-review.png");

    // 06. Requests list (/requests?tab=all) — task 23
    await employeePage.goto("/requests?tab=all");
    await expect(employeePage.getByRole("heading", { name: t("requests.title") })).toBeVisible();
    await captureScreen(employeePage, "06-requests.png");

    // 07. Request detail (/requests/:id) — task 23
    await adminPage.goto(`/requests/${pendingRequestId}`);
    await expect(adminPage.locator("h1")).toBeVisible();
    await captureScreen(adminPage, "07-request-detail.png");

    // 08. Approval queue (/approvals) — task 25
    await adminPage.goto("/approvals");
    await expect(adminPage.getByRole("heading", { name: t("nav.approvals") })).toBeVisible();
    await captureScreen(adminPage, "08-approvals.png");

    // 09. People directory (/people) — task 33
    await employeePage.goto("/people");
    await expect(employeePage.getByRole("heading", { name: t("people.title") })).toBeVisible();
    await captureScreen(employeePage, "09-people.png");

    // 10. Person card as employee (/people/:id) — task 33
    await employeePage.goto(`/people/${aliceMe.person.id}`);
    await expect(employeePage.locator("h1")).toBeVisible();
    await captureScreen(employeePage, "10-person-detail.png");

    // 11. Person card as admin with offboarding/accounts (/people/:id) — task 27
    await adminPage.goto(`/people/${bobPerson.id}`);
    await expect(
      adminPage.getByRole("button", { name: t("offboarding.action.start") }),
    ).toBeVisible();
    await captureScreen(adminPage, "11-person-offboarding.png");

    // 12. Resource card (/catalog/:id) — task 35
    await employeePage.goto(`/catalog/${devTeam.id}`);
    await expect(employeePage.locator("h1")).toBeVisible();
    await captureScreen(employeePage, "12-resource-card.png");

    // 13. Onboarding (/onboarding) — task 26
    await adminPage.goto("/onboarding");
    await expect(adminPage.getByRole("heading", { name: t("onboarding.title") })).toBeVisible();
    await captureScreen(adminPage, "13-onboarding.png");

    // 14. Audit log (/audit) — task 28
    await adminPage.goto("/audit");
    await expect(adminPage.getByRole("heading", { name: t("audit.title") })).toBeVisible();
    await captureScreen(adminPage, "14-audit.png");

    // 15. Reconciliation / Drift (/drift) — task 29
    await adminPage.goto("/drift");
    await expect(adminPage.getByRole("heading", { name: t("drift.title") })).toBeVisible();
    await captureScreen(adminPage, "15-drift.png");

    // 16. Catalog management (/admin/catalog) — task 30
    await adminPage.goto("/admin/catalog");
    await expect(adminPage.getByRole("heading", { name: t("catalogAdmin.title") })).toBeVisible();
    await captureScreen(adminPage, "16-catalog-admin.png");

    // 17. Catalog management resource form (/admin/catalog/:id) — task 30
    await adminPage.goto(`/admin/catalog/${devTeam.id}`);
    await expect(adminPage.locator("h1")).toBeVisible();
    await captureScreen(adminPage, "17-catalog-admin-form.png");

    // 18. Catalog import (/admin/import) — task 32
    await adminPage.goto("/admin/import");
    await expect(adminPage.getByRole("heading", { name: t("catalogImport.title") })).toBeVisible();
    await captureScreen(adminPage, "18-catalog-import.png");

    // 19. Users and roles (/admin/users) — task 31
    await adminPage.goto("/admin/users");
    await expect(adminPage.getByRole("heading", { name: t("users.title") })).toBeVisible();
    await captureScreen(adminPage, "19-users-roles.png");

    // 20. Systems (/admin/systems) — task 21
    await adminPage.goto("/admin/systems");
    await expect(adminPage.getByRole("heading", { name: t("systems.title") })).toBeVisible();
    await captureScreen(adminPage, "20-systems.png");

    // 21. System detail (/systems/keycloak) — task 36
    await adminPage.goto("/systems/keycloak");
    await expect(adminPage.locator("h1")).toBeVisible();
    await captureScreen(adminPage, "21-system-detail.png");

    // 22. Settings (/admin/settings) — task 36
    await adminPage.goto("/admin/settings");
    await expect(adminPage.getByRole("heading", { name: t("settings.title") })).toBeVisible();
    await captureScreen(adminPage, "22-settings.png");
  } finally {
    await employeeContext.close();
    await adminContext.close();
  }
});
