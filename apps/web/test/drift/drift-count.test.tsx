import {
  createDriftItem,
  createMeResponse,
  createReconcileSummaryResponse,
} from "@dopusk/contract/testing";
import { ToastProvider } from "@dopusk/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { I18nProvider } from "../../src/lib/i18n";
import { createQueryClient } from "../../src/lib/query";
import { mockServer } from "../../src/mocks/server";
import { routeTree } from "../../src/routeTree.gen";

beforeAll(() => {
  mockServer.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterAll(() => {
  mockServer.close();
});

it.each([
  { locale: "en", count: 1, hasMore: false, expected: "1 item" },
  { locale: "en", count: 1, hasMore: true, expected: "1+ items" },
  { locale: "en", count: 2, hasMore: false, expected: "2 items" },
  { locale: "ru", count: 1, hasMore: false, expected: "1 строка" },
  { locale: "ru", count: 2, hasMore: false, expected: "2 строки" },
  { locale: "ru", count: 5, hasMore: false, expected: "5 строк" },
  { locale: "ru", count: 21, hasMore: false, expected: "21 строка" },
] as const)(
  "localizes the $locale footer for $count rows (more: $hasMore)",
  async ({ locale, count, hasMore, expected }) => {
    mockServer.use(
      http.get("*/api/me", () => HttpResponse.json(createMeResponse({ role: "admin", locale }))),
      http.get("*/api/reconcile/summary", () =>
        HttpResponse.json(createReconcileSummaryResponse()),
      ),
      http.get("*/api/drift", () =>
        HttpResponse.json({
          items: Array.from({ length: count }, (_, id) => createDriftItem({ id: id + 1 })),
          nextCursor: hasMore ? "next-page" : null,
        }),
      ),
    );

    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/drift"] }),
      context: { productName: "dopusk" },
    });

    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <I18nProvider initialLocale={locale}>
          <ToastProvider closeLabel="Close">
            <RouterProvider router={router} />
          </ToastProvider>
        </I18nProvider>
      </QueryClientProvider>,
    );

    await screen.findAllByText("Grafana Editor");
    expect(screen.getByText(expected)).toBeTruthy();
  },
);
