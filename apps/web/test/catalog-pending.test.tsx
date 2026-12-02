import { createCatalogItem, createMeResponse } from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { I18nProvider } from "../src/lib/i18n";
import { createQueryClient } from "../src/lib/query";
import { resetMockState } from "../src/mocks/controller";
import { mockServer } from "../src/mocks/server";
import { routeTree } from "../src/routeTree.gen";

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

async function renderCatalogWith(pendingItem: ReturnType<typeof createCatalogItem>) {
  mockServer.use(
    http.get("*/api/me", () => HttpResponse.json(createMeResponse())),
    http.get("*/api/catalog", () =>
      HttpResponse.json({
        items: [pendingItem],
        total: 1,
        nextCursor: null,
        snapshotAt: "2026-11-29T10:00:00Z",
        snapshotStale: false,
      }),
    ),
  );

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/catalog"] }),
    context: { productName: "dopusk" },
  });
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <I18nProvider initialLocale="en">
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("Grafana Editor");
  return screen.findByText("Pending");
}

describe("catalog row with a pending request", () => {
  it("links the pending marker to the request page by the request id", async () => {
    const pending = await renderCatalogWith(
      createCatalogItem({
        id: 10,
        name: "Grafana Editor",
        code: "grafana-editors",
        pendingItemId: 214,
        pendingRequestId: 87,
      }),
    );

    expect(pending.closest("a")?.getAttribute("href")).toBe("/requests/87");
  });

  it("shows plain text when the projection carries no request id", async () => {
    const pending = await renderCatalogWith(
      createCatalogItem({
        id: 10,
        name: "Grafana Editor",
        code: "grafana-editors",
        pendingItemId: 214,
      }),
    );

    expect(pending.closest("a")).toBeNull();
    expect(document.querySelector('a[href*="/requests/"]')).toBeNull();
  });
});
