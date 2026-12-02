import {
  createCatalogItem,
  createEffectiveSettings,
  createMeResponse,
} from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { catalogItemToDraftItem, writeRequestDraft } from "../src/features/catalog/draftStore";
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

async function openCart(role: "admin" | "user", requestVisibility: "all" | "participants") {
  const me = createMeResponse({ role });
  const item = createCatalogItem({ id: 10, name: "Grafana Editor", code: "grafana-editors" });
  mockServer.use(
    http.get("*/api/me", () => HttpResponse.json(me)),
    http.get("*/api/settings/effective", () =>
      HttpResponse.json(createEffectiveSettings({ requestForOthers: true, requestVisibility })),
    ),
    http.get("*/api/catalog", () =>
      HttpResponse.json({
        items: [item],
        total: 1,
        nextCursor: null,
        snapshotAt: "2026-11-29T10:00:00Z",
        snapshotStale: false,
      }),
    ),
  );
  writeRequestDraft(me.person.id, {
    recipientMode: "me",
    recipient: null,
    items: [catalogItemToDraftItem(item)],
    justification: "",
    updatedAt: Date.now(),
  });

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/catalog?panel=cart"] }),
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
}

describe("the cart's choice of a recipient", () => {
  it("offers request-for-someone-else while request visibility is open", async () => {
    await openCart("user", "all");

    expect(await screen.findByRole("button", { name: "For someone else" })).toBeTruthy();
  });

  it("hides request-for-someone-else from an employee while request visibility is participants", async () => {
    await openCart("user", "participants");

    await screen.findByText(
      "While requests are visible only to participants, you can request access only for yourself",
    );
    expect(screen.queryByRole("button", { name: "For someone else" })).toBeNull();
  });

  it("keeps request-for-someone-else for an admin while request visibility is participants", async () => {
    await openCart("admin", "participants");

    expect(await screen.findByRole("button", { name: "For someone else" })).toBeTruthy();
  });
});
