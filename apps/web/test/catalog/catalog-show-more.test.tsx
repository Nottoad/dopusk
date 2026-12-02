import { createCatalogItem, createMeResponse } from "@dopusk/contract/testing";
import { ThemeProvider, ToastProvider } from "@dopusk/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { I18nProvider } from "../../src/lib/i18n";
import { createQueryClient } from "../../src/lib/query";
import { resetMockState } from "../../src/mocks/controller";
import { mockServer } from "../../src/mocks/server";
import { routeTree } from "../../src/routeTree.gen";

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

function renderRoute(initialPath: string) {
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createRouter({
    routeTree,
    history,
    context: { productName: "dopusk" },
  });
  const queryClient = createQueryClient({ retry: false });

  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale="en">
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

function mockTwoPageCatalog(requestedCursors: Array<string | null>) {
  let failNextPage = true;
  mockServer.use(
    http.get("*/api/me", () =>
      HttpResponse.json(createMeResponse({ role: "admin", locale: "en" })),
    ),
    http.get("*/api/catalog", ({ request }) => {
      const cursor = new URL(request.url).searchParams.get("cursor");
      requestedCursors.push(cursor);
      if (cursor !== "p2") {
        return HttpResponse.json({
          items: [createCatalogItem({ id: 1, name: "First Page Access" })],
          nextCursor: "p2",
        });
      }
      if (failNextPage) {
        failNextPage = false;
        return new HttpResponse(null, { status: 500 });
      }
      return HttpResponse.json({
        items: [createCatalogItem({ id: 2, name: "Second Page Access" })],
        nextCursor: null,
      });
    }),
  );
}

describe("@dopusk/web catalog show more", () => {
  it("resumes a failed next page from the connection banner", async () => {
    const requestedCursors: Array<string | null> = [];
    mockTwoPageCatalog(requestedCursors);

    renderRoute("/catalog");
    await screen.findByRole("link", { name: "First Page Access" });
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(2));

    const banner = document.querySelector(".ban.err");
    if (!(banner instanceof HTMLElement)) throw new Error("Missing connection banner");
    fireEvent.click(within(banner).getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(requestedCursors).toHaveLength(3));
    expect(requestedCursors).toEqual([null, "p2", "p2"]);
    await screen.findByRole("link", { name: "Second Page Access" });
    expect(screen.getByRole("link", { name: "First Page Access" })).toBeDefined();
  });

  it("marks a failed next page as an error in the footer", async () => {
    mockTwoPageCatalog([]);

    const { container } = renderRoute("/catalog");
    await screen.findByRole("link", { name: "First Page Access" });
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(2));

    const footerError = container.querySelector(".panel-f .err-tx");
    expect(footerError).not.toBeNull();
    expect(footerError?.textContent).not.toBe("");
    expect(screen.getByText("Showing 1+ items")).toBeDefined();
  });
});
