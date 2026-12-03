import {
  createAdminEntitlementDetail,
  createMeResponse,
  createTaskResponse,
} from "@dopusk/contract/testing";
import { ThemeProvider, ToastProvider } from "@dopusk/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { I18nProvider } from "../../src/lib/i18n";
import { createQueryClient } from "../../src/lib/query";
import { resetMockState } from "../../src/mocks/controller";
import { mockServer } from "../../src/mocks/server";
import { routeTree } from "../../src/routeTree.gen";
import { catalogKeys } from "../../src/services";

beforeAll(() => {
  mockServer.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  resetMockState();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterAll(() => {
  mockServer.close();
});

function renderRoute(initialPath: string, locale: "en" | "ru" = "en") {
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createRouter({
    routeTree,
    history,
    context: { productName: "dopusk" },
  });
  const queryClient = createQueryClient({ retry: false });

  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={locale}>
        <ThemeProvider>
          <ToastProvider closeLabel="Close">
            <RouterProvider router={router} />
          </ToastProvider>
        </ThemeProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );

  return { ...rendered, router, queryClient };
}

function mockApplyPanel() {
  let retried = false;
  mockServer.use(
    http.get("*/api/me", () =>
      HttpResponse.json(createMeResponse({ role: "admin", locale: "en" })),
    ),
    http.get("*/api/admin/entitlements/10", () =>
      HttpResponse.json(
        createAdminEntitlementDetail({
          id: 10,
          applyState: retried ? "retrying" : "failed",
          lastApplyError: retried ? "system_unavailable" : "group_missing",
        }),
      ),
    ),
    http.post("*/api/admin/entitlements/10/apply", () => {
      retried = true;
      return HttpResponse.json({ taskId: 888 }, { status: 202 });
    }),
    http.get("*/api/tasks/888", () =>
      HttpResponse.json(createTaskResponse({ id: 888, status: "queued", attempts: 1 })),
    ),
  );
  return () => retried;
}

it("shows the connector action with the stored apply failure", async () => {
  mockApplyPanel();
  renderRoute("/admin/catalog/10");
  await screen.findByText("Not applied");
  expect(screen.getByText("group not found in the system")).toBeDefined();
  expect(screen.getByText("Fix the resource in the catalog, then retry")).toBeDefined();
});

it("keeps the catalog retry state while its job is polled", async () => {
  const started = mockApplyPanel();
  const { queryClient } = renderRoute("/admin/catalog/10");
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await waitFor(() => expect(started()).toBe(true));
  await screen.findByText("Waiting to apply");
  await act(() => queryClient.refetchQueries({ queryKey: catalogKeys.adminDetail(10) }));
  expect(await screen.findByText("Retrying")).toBeDefined();
  expect(screen.getByText("the system is unavailable")).toBeDefined();
  expect(screen.getByText("dopusk will retry automatically.")).toBeDefined();
  expect(screen.queryByText("Waiting to apply")).toBeNull();
});
