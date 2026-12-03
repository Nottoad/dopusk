import type { SystemLastCheck } from "@dopusk/contract";
import {
  createAdminSettingsResponse,
  createAdminSystemSummary,
  createMeResponse,
  createSetupState,
  createTaskAccepted,
  createTaskResponse,
} from "@dopusk/contract/testing";
import { getReasonText, type Locale, translate } from "@dopusk/i18n";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../src/lib/i18n";
import { createQueryClient } from "../src/lib/query";
import { mockServer } from "../src/mocks/server";
import { routeTree } from "../src/routeTree.gen";

const failedCheck = {
  ok: false,
  checkedAt: "2026-11-27T12:40:10Z",
  error: { code: "system_denied" },
  missingPermissions: ["groups_view"],
  warnings: ["version_unknown"],
} satisfies SystemLastCheck;

const passedCheck = {
  ok: true,
  checkedAt: "2026-11-27T12:40:00Z",
  warnings: ["version_unknown"],
} satisfies SystemLastCheck;

beforeAll(() => mockServer.listen({ onUnhandledFrame: "error" }));

afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  window.sessionStorage.clear();
});

afterAll(() => mockServer.close());

function renderCheck(path: string, locale: Locale, lastCheck: SystemLastCheck) {
  const taskReply = vi.fn(() =>
    HttpResponse.json(createTaskResponse({ operation: "check_connection", result: failedCheck })),
  );
  mockServer.use(
    http.get("*/api/me", () => HttpResponse.json(createMeResponse({ role: "admin", locale }))),
    http.get("*/api/admin/settings", () => HttpResponse.json(createAdminSettingsResponse())),
    http.get("*/api/admin/setup", () => HttpResponse.json(createSetupState())),
    http.get("*/api/admin/systems", () =>
      HttpResponse.json({ items: [createAdminSystemSummary({ lastCheck })] }),
    ),
    http.post("*/api/admin/systems/keycloak/check", () =>
      HttpResponse.json(createTaskAccepted(), { status: 202 }),
    ),
    http.get("*/api/tasks/901", taskReply),
  );

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { productName: "dopusk" },
  });
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <I18nProvider initialLocale={locale}>
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return taskReply;
}

describe.each([
  { path: "/admin/systems", locale: "en", action: "Test connection" },
  { path: "/systems/keycloak", locale: "ru", action: "Проверить связь" },
  { path: "/admin/setup?step=systems", locale: "en", action: "Check Keycloak" },
] satisfies Array<{ path: string; locale: Locale; action: string }>)(
  "connection check in $path ($locale)",
  ({ path, locale, action }) => {
    const reason = getReasonText(locale, "connector", "system_denied");
    const permission = getReasonText(locale, "checkPermission", "groups_view");
    const warning = getReasonText(locale, "checkWarning", "version_unknown").replaceAll(
      "\u00a0",
      " ",
    );

    it("shows the saved failure reason, missing permission and warning", async () => {
      renderCheck(path, locale, failedCheck);
      await screen.findAllByText(reason);
      expect(screen.queryAllByText(permission, { exact: false }).length).toBeGreaterThan(0);
      expect(screen.queryAllByText(warning, { exact: false }).length).toBeGreaterThan(0);
    });

    it("shows warnings after a passed saved check", async () => {
      renderCheck(path, locale, passedCheck);
      await screen.findAllByText(translate(locale, "systems.connected"), { exact: false });
      expect(screen.queryAllByText(warning, { exact: false }).length).toBeGreaterThan(0);
    });

    it("shows the failure from a completed task while the saved check still shows success", async () => {
      const taskReply = renderCheck(path, locale, passedCheck);
      const button = await screen.findByRole("button", { name: action });
      fireEvent.click(button);
      await waitFor(() => {
        expect(taskReply).toHaveBeenCalledOnce();
        expect(screen.getByRole("button", { name: action })).toHaveProperty("disabled", false);
      });
      expect(screen.queryAllByText(reason).length).toBeGreaterThan(0);
      expect(screen.queryAllByText(permission, { exact: false }).length).toBeGreaterThan(0);
      expect(screen.queryAllByText(warning, { exact: false }).length).toBeGreaterThan(0);
      expect(screen.queryAllByText(translate(locale, "systems.connected"))).toHaveLength(0);
      expect(
        screen.queryByText(translate(locale, "systems.toastConnected", { system: "Keycloak" })),
      ).toBeNull();
    });
  },
);
