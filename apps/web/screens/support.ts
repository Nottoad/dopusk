import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createTranslator, type Locale } from "@dopusk/i18n";
import { type Browser, expect, type Page } from "@playwright/test";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const API_BASE = "http://localhost:3000";
const STAND_USER_PASSWORD = "test-user-password";

export interface StandView {
  locale: Locale;
  theme: "light" | "dark";
}

export interface MeData {
  person: { id: number; login: string };
  role: string;
  locale: Locale;
}

interface CatalogListItem {
  id: number;
  code: string;
  name: string;
  mine?: { grantId: number; expiresAt?: string };
  pendingItemId?: number;
}

interface ApprovalQueueResponse {
  items: Array<{
    itemId: number;
    requestId: number;
    entitlement: { id: number; code: string };
    beneficiary: { id: number; login: string };
    justification: string;
    isOwn?: boolean;
  }>;
}

interface PeopleListResponse {
  items: Array<{ id: number; login: string; fullName: string }>;
}

interface TaskStatusResponse {
  status: "queued" | "running" | "done" | "failed";
}

export async function apiJson<T>(
  page: Page,
  method: "GET" | "POST" | "PUT" | "PATCH",
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await page.request.fetch(`${API_BASE}${path}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    data: body,
  });
  const text = await res.text();
  if (!res.ok()) {
    throw new Error(`${method} ${path} failed with HTTP ${res.status()}: ${text}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

async function waitForTask(page: Page, taskId: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const task = await apiJson<TaskStatusResponse>(page, "GET", `/api/tasks/${taskId}`);
        return task.status;
      },
      { timeout: 60_000, intervals: [500] },
    )
    .toBe("done");
}

export async function signInInBrowser(
  page: Page,
  username: string,
  view: StandView,
): Promise<void> {
  const t = createTranslator(view.locale);

  await page.addInitScript((theme) => {
    window.localStorage.setItem("dopusk.theme", theme);
  }, view.theme);

  await page.goto("/login");
  const ssoButton = page.getByRole("button", { name: t("auth.signInSso") });
  await expect(ssoButton).toBeVisible();

  for (let attempt = 0; attempt <= 6; attempt += 1) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes("/api/auth/sign-in/social") && res.request().method() === "POST",
      ),
      attempt === 0
        ? ssoButton.click()
        : page.getByRole("button", { name: t("common.retry") }).click(),
    ]);

    if (response.status() !== 429) {
      expect(response.ok()).toBe(true);
      await page.waitForSelector("#kc-form-login");
      break;
    }

    const retryAfterSec = Number(response.headers()["x-retry-after"] ?? "10");
    const retryDeadline = Date.now() + Math.max(1, retryAfterSec) * 1000;
    await expect
      .poll(() => Date.now() >= retryDeadline, {
        timeout: Math.max(15_000, (retryAfterSec + 5) * 1000),
        intervals: [500],
      })
      .toBe(true);
  }

  await page.locator("#username").fill(username);
  await page.locator("#password").fill(STAND_USER_PASSWORD);
  await page.locator("#kc-login").click();

  // A profile created earlier may still hold another locale, so the first page can be in it.
  await expect(page.getByRole("complementary").getByRole("navigation")).toBeVisible({
    timeout: 20_000,
  });

  const me = await apiJson<MeData>(page, "GET", "/api/me");
  if (me.locale !== view.locale) {
    await apiJson(page, "PATCH", "/api/me", { locale: view.locale });
    await page.reload();
  }
}

export async function waitForPageSettled(page: Page): Promise<void> {
  await expect(page.locator("[aria-busy='true'], .skel")).toHaveCount(0, { timeout: 20_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}

export interface StandFixtureTexts {
  aliceJustification: string;
  bobJustification: string;
}

export interface StandFixture {
  devTeam: CatalogListItem;
  devTeamBackend: CatalogListItem;
  qaTeam: CatalogListItem;
  aliceMe: MeData;
  bobPerson: { id: number; login: string; fullName: string };
  pendingRequestId: number;
}

export async function prepareStand(
  browser: Browser,
  pages: { employeePage: Page; adminPage: Page },
  view: StandView,
  texts: StandFixtureTexts,
): Promise<StandFixture> {
  const { employeePage, adminPage } = pages;

  // Ensure initial catalog fixture is seeded idempotently.
  execFileSync("bun", ["run", "stand:seed"], {
    cwd: REPO_ROOT,
    stdio: "pipe",
  });

  // Ensure bob and carol exist as people in dopusk.
  const peopleData = await apiJson<PeopleListResponse>(adminPage, "GET", "/api/people?limit=100");
  for (const login of ["bob", "carol"]) {
    if (!peopleData.items.some((p) => p.login === login)) {
      const ctx = await browser.newContext();
      try {
        const p = await ctx.newPage();
        await signInInBrowser(p, login, view);
      } finally {
        await ctx.close();
      }
    }
  }

  // Refresh Keycloak snapshot and verify connection so systems, import, and drift are populated.
  const checkTask = await apiJson<{ taskId: string }>(
    adminPage,
    "POST",
    "/api/admin/systems/keycloak/check",
  );
  await waitForTask(adminPage, checkTask.taskId);

  const refreshTask = await apiJson<{ taskId: string }>(
    adminPage,
    "POST",
    "/api/admin/systems/keycloak/refresh",
  );
  await waitForTask(adminPage, refreshTask.taskId);

  const catalog = await apiJson<{ items: CatalogListItem[] }>(
    employeePage,
    "GET",
    "/api/catalog?limit=100",
  );
  const devTeam = catalog.items.find((item) => item.code === "dev-team");
  const devTeamBackend = catalog.items.find((item) => item.code === "dev-team-backend");
  const opsTeam = catalog.items.find((item) => item.code === "ops-team");
  const qaTeam = catalog.items.find((item) => item.code === "qa-team");
  if (!devTeam || !devTeamBackend || !opsTeam || !qaTeam) {
    throw new Error("Expected seeded catalog entitlements to be present");
  }

  // Ensure alice has active dev-team (perpetual) and dev-team-backend (timed) grants.
  const toRequestForAlice: Array<{ entitlementId: number; perpetual: boolean }> = [];
  if (!devTeam.mine && !devTeam.pendingItemId) {
    toRequestForAlice.push({ entitlementId: devTeam.id, perpetual: true });
  }
  if (!devTeamBackend.mine && !devTeamBackend.pendingItemId) {
    toRequestForAlice.push({ entitlementId: devTeamBackend.id, perpetual: false });
  }

  if (toRequestForAlice.length > 0) {
    const futureDate = new Date(Date.now() + 25 * 86_400_000).toISOString();
    await apiJson(employeePage, "POST", "/api/requests", {
      justification: texts.aliceJustification,
      items: toRequestForAlice.map((entry) =>
        entry.perpetual
          ? { entitlementId: entry.entitlementId, perpetual: true }
          : { entitlementId: entry.entitlementId, perpetual: false, requestedUntil: futureDate },
      ),
    });
  }

  // Approve pending items for alice's dev-team and dev-team-backend via adminPage.
  const approvalsBefore = await apiJson<ApprovalQueueResponse>(
    adminPage,
    "GET",
    "/api/approvals?limit=100",
  );
  for (const item of approvalsBefore.items) {
    if (
      !item.isOwn &&
      item.beneficiary.login === "alice" &&
      (item.entitlement.code === "dev-team" || item.entitlement.code === "dev-team-backend")
    ) {
      await apiJson(adminPage, "POST", `/api/request-items/${item.itemId}/decision`, {
        decision: "approved",
      });
    }
  }

  await expect
    .poll(
      async () => {
        const grants = await apiJson<{
          items: Array<{ entitlement: { code: string }; status: string }>;
        }>(employeePage, "GET", "/api/grants/mine");
        const hasDev = grants.items.some(
          (g) => g.entitlement.code === "dev-team" && g.status === "active",
        );
        const hasBackend = grants.items.some(
          (g) => g.entitlement.code === "dev-team-backend" && g.status === "active",
        );
        return hasDev && hasBackend;
      },
      { timeout: 45_000, intervals: [1000] },
    )
    .toBe(true);

  // Ensure there is a pending request with the given justification in the approval queue.
  const currentApprovals = await apiJson<ApprovalQueueResponse>(
    adminPage,
    "GET",
    "/api/approvals?limit=100",
  );
  let pendingRequestId = currentApprovals.items.find(
    (item) => !item.isOwn && item.justification === texts.bobJustification,
  )?.requestId;
  if (!pendingRequestId) {
    const bobCtx = await browser.newContext();
    try {
      const bobPage = await bobCtx.newPage();
      await signInInBrowser(bobPage, "bob", view);
      const createdReq = await apiJson<{ id: number }>(bobPage, "POST", "/api/requests", {
        justification: texts.bobJustification,
        items: [
          { entitlementId: qaTeam.id, perpetual: true },
          {
            entitlementId: devTeamBackend.id,
            perpetual: false,
            requestedUntil: new Date(Date.now() + 14 * 86_400_000).toISOString(),
          },
        ],
      });
      pendingRequestId = createdReq.id;
    } finally {
      await bobCtx.close();
    }
  }

  const aliceMe = await apiJson<MeData>(employeePage, "GET", "/api/me");
  const allPeople = await apiJson<PeopleListResponse>(adminPage, "GET", "/api/people?limit=100");
  const bobPerson = allPeople.items.find((p) => p.login === "bob") ?? allPeople.items[0];
  if (!bobPerson) {
    throw new Error("Expected bob in people list");
  }

  return { devTeam, devTeamBackend, qaTeam, aliceMe, bobPerson, pendingRequestId };
}
