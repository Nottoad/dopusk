import type { SystemLastCheck } from "@dopusk/contract";
import {
  createAdminSettingsResponse,
  createAdminSystemSummary,
  createErrorEnvelope,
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
  warnings: ["admin_permissions_disabled"],
} satisfies SystemLastCheck;

const passedCheck = {
  ok: true,
  checkedAt: "2026-11-27T12:40:00Z",
  warnings: ["admin_permissions_disabled"],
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
    const warning = getReasonText(locale, "checkWarning", "admin_permissions_disabled").replaceAll(
      "\u00a0",
      " ",
    );

    it("shows the saved failure reason, missing permission and warning", async () => {
      renderCheck(path, locale, failedCheck);
      await screen.findAllByText(reason);
      expect(screen.queryAllByText(permission, { exact: false }).length).toBeGreaterThan(0);
      expect(screen.getAllByText(warning).length).toBeGreaterThan(0);
    });

    it("shows warnings after a passed saved check", async () => {
      renderCheck(path, locale, passedCheck);
      await screen.findAllByText(translate(locale, "systems.connected"), { exact: false });
      expect(screen.getAllByText(warning).length).toBeGreaterThan(0);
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
      expect(screen.getAllByText(warning).length).toBeGreaterThan(0);
      expect(screen.queryAllByText(translate(locale, "systems.connected"))).toHaveLength(0);
      expect(
        screen.queryByText(translate(locale, "systems.toastConnected", { system: "Keycloak" })),
      ).toBeNull();
    });
  },
);

describe("connection check request on the systems list", () => {
  const checkAction = "Test connection";
  const refreshAction = "Refresh snapshot: Keycloak";

  function renderList(handlers: Parameters<typeof mockServer.use>) {
    mockServer.use(
      http.get("*/api/me", () => HttpResponse.json(createMeResponse({ role: "admin" }))),
      http.get("*/api/admin/settings", () => HttpResponse.json(createAdminSettingsResponse())),
      http.get("*/api/admin/setup", () => HttpResponse.json(createSetupState())),
      http.get("*/api/admin/systems", () =>
        HttpResponse.json({ items: [createAdminSystemSummary()] }),
      ),
      // The job stays queued, so the list keeps polling it.
      http.get("*/api/tasks/901", () =>
        HttpResponse.json(createTaskResponse({ operation: "check_connection", status: "queued" })),
      ),
      ...handlers,
    );

    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/admin/systems"] }),
      context: { productName: "dopusk" },
    });
    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <I18nProvider initialLocale="en">
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>,
    );
  }

  function heldReply() {
    let accept = () => {};
    const held = new Promise<void>((resolve) => {
      accept = resolve;
    });
    return { held, accept: () => accept() };
  }

  it("locks the check action from its request to the end of the job and keeps its label", async () => {
    const reply = heldReply();
    renderList([
      http.post("*/api/admin/systems/keycloak/check", async () => {
        await reply.held;
        return HttpResponse.json(createTaskAccepted(), { status: 202 });
      }),
    ]);

    fireEvent.click(await screen.findByRole("button", { name: checkAction }));
    // The button remounts once it turns busy.
    const action = () => screen.getByRole("button", { name: checkAction });
    await waitFor(() => expect(action()).toHaveProperty("disabled", true));
    expect(action().textContent).toBe(checkAction);

    reply.accept();
    await waitFor(() => expect(screen.getAllByText("Checking…").length).toBeGreaterThan(0));
    expect(action()).toHaveProperty("disabled", true);
    expect(action().textContent).toBe(checkAction);
  });

  it("locks the check action while the snapshot refresh request is in flight", async () => {
    const reply = heldReply();
    renderList([
      http.post("*/api/admin/systems/keycloak/refresh", async () => {
        await reply.held;
        return HttpResponse.json(createTaskAccepted(), { status: 202 });
      }),
    ]);

    fireEvent.click(await screen.findByRole("button", { name: refreshAction }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: checkAction })).toHaveProperty("disabled", true),
    );
    expect(screen.queryAllByText("Checking…")).toHaveLength(0);
    reply.accept();
  });

  it("unlocks the check action when its request fails", async () => {
    renderList([
      http.post("*/api/admin/systems/keycloak/check", () =>
        HttpResponse.json(createErrorEnvelope("internal"), { status: 500 }),
      ),
    ]);

    const check = await screen.findByRole("button", { name: checkAction });
    fireEvent.click(check);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: checkAction })).toHaveProperty("disabled", false),
    );
  });
});
