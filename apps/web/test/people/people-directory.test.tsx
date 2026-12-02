import { createMeResponse, createPersonDirectoryItem } from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  const result = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale="en">
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );

  return { ...result, router, queryClient };
}

describe("@dopusk/web people directory", () => {
  it("appends the next page with Show more and keeps the cursor out of the address", async () => {
    const requestedCursors: Array<string | null> = [];
    mockServer.use(
      http.get("*/api/me", () =>
        HttpResponse.json(createMeResponse({ role: "admin", adminCount: 2 })),
      ),
      http.get("*/api/people", ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        requestedCursors.push(cursor);
        return HttpResponse.json(
          cursor === "p-page-2"
            ? {
                items: [
                  createPersonDirectoryItem({
                    id: 3,
                    login: "page.two",
                    fullName: "Person Page Two",
                  }),
                ],
                nextCursor: null,
              }
            : {
                items: [
                  createPersonDirectoryItem({ id: 1, login: "person.one", fullName: "Person One" }),
                  createPersonDirectoryItem({ id: 2, login: "person.two", fullName: "Person Two" }),
                ],
                nextCursor: "p-page-2",
              },
        );
      }),
    );

    const { router } = renderRoute("/people");
    await screen.findByText("Person One");
    expect(screen.queryByText("Person Page Two")).toBeNull();
    const showMore = screen.getByRole("button", { name: "Show more" });
    expect(screen.getByText("People shown: 2+")).toBeDefined();

    fireEvent.click(showMore);

    await screen.findByText("Person Page Two");
    expect(screen.getByText("Person One")).toBeDefined();
    expect(screen.getByText("People shown: 3")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
    expect(requestedCursors).toEqual([null, "p-page-2"]);
    expect(router.state.location.search).toEqual({});
    expect(router.state.location.href).toBe("/people");
  });
});
