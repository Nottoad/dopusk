import { resolve } from "node:path";
import type { SetupStateResponse } from "@dopusk/contract";
import { createTranslator } from "@dopusk/i18n";
import { expect, test } from "@playwright/test";
import {
  apiJson,
  captureScreen,
  LOCALES,
  newStandContext,
  type StandView,
  screenshotRoot,
  signInInBrowser,
  THEMES,
} from "./support";

test("capture the first-run setup wizard for the site before stand:seed", async ({ browser }) => {
  for (const locale of LOCALES) {
    const t = createTranslator(locale);
    for (const theme of THEMES) {
      const view: StandView = { locale, theme };
      await test.step(`${locale} / ${theme}`, async () => {
        const context = await newStandContext(browser, view);
        try {
          const page = await context.newPage();
          await signInInBrowser(page, "dopusk-admin", view);
          const setup = await apiJson<SetupStateResponse>(page, "GET", "/api/admin/setup");
          expect(setup.completedAt, "Run this project before bun run stand:seed").toBeUndefined();
          await page.goto("/admin/setup");
          await expect(
            page.getByRole("heading", { name: t("setup.title"), exact: true }),
          ).toBeVisible();
          await expect(
            page.getByText(t("setup.hint.signIn"), { exact: true }).first(),
          ).toBeVisible();
          await captureScreen(
            page,
            view,
            resolve(screenshotRoot(), "apps/site/public/screens", locale, theme),
            "setup.png",
          );
        } finally {
          await context.close();
        }
      });
    }
  }
});
