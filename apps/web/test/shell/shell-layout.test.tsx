import { createMeResponse } from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { I18nProvider } from "../../src/lib/i18n";
import { createQueryClient } from "../../src/lib/query";
import { resetMockState } from "../../src/mocks/controller";
import { mockServer } from "../../src/mocks/server";
import { routeTree } from "../../src/routeTree.gen";

let originalInnerWidth = 1024;

beforeAll(() => {
  mockServer.listen({ onUnhandledFrame: "error" });
  originalInnerWidth = window.innerWidth;
});

afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  resetMockState();
  window.localStorage.clear();
  window.sessionStorage.clear();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: originalInnerWidth,
  });
});

afterAll(() => {
  mockServer.close();
});

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
  fireEvent(window, new Event("resize"));
}

function renderShell(initialWidth = 1280) {
  setViewportWidth(initialWidth);
  mockServer.use(
    http.get("*/api/me", () => HttpResponse.json(createMeResponse({ locale: "en", role: "user" }))),
  );

  const history = createMemoryHistory({ initialEntries: ["/"] });
  const router = createRouter({
    routeTree,
    history,
    context: { productName: "dopusk" },
  });
  const queryClient = createQueryClient({ retry: false });

  return render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale="en">
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("shell footer controls (#55) and drawer breakpoint below 1024 (#45)", () => {
  it("places language and theme controls at the bottom of the left sidebar and keeps search + user menu in topbar", async () => {
    const { container } = renderShell(1280);

    const nav = await screen.findByRole("navigation", { name: "Primary navigation" });
    await waitFor(() => {
      expect(within(nav).getByText("My access")).toBeDefined();
    });

    const side = container.querySelector("aside.app-side");
    const sideFoot = container.querySelector("aside.app-side .side-foot");
    const topbar = container.querySelector("header.app-top");
    const desktopRight = container.querySelector("header.app-top .tb-d");
    const searchWrap = container.querySelector("header.app-top .tb-search-wrap");

    expect(side).not.toBeNull();
    expect(sideFoot).not.toBeNull();
    expect(topbar).not.toBeNull();
    expect(desktopRight).not.toBeNull();
    expect(searchWrap).not.toBeNull();

    if (!sideFoot || !desktopRight || !searchWrap) return;

    // Language & theme buttons live in sidebar footer with icon + short label.
    const langBtn = within(sideFoot as HTMLElement).getByRole("button", {
      name: "Language: English",
    });
    const themeBtn = within(sideFoot as HTMLElement).getByRole("button", { name: "Switch theme" });
    expect(within(langBtn).getByText("EN")).toBeDefined();
    expect(within(themeBtn).getByText("Dark")).toBeDefined();

    // Topbar desktop section keeps only user menu, no language/theme controls.
    expect(
      within(desktopRight as HTMLElement).queryByRole("button", { name: "Language: English" }),
    ).toBeNull();
    expect(
      within(desktopRight as HTMLElement).queryByRole("button", { name: "Switch theme" }),
    ).toBeNull();
    expect(
      within(desktopRight as HTMLElement).getByRole("button", { name: "Account menu" }),
    ).toBeDefined();
    expect(within(searchWrap as HTMLElement).getByRole("searchbox")).toBeDefined();

    // Clicking sidebar theme button updates short label to Light and toggles dark class.
    fireEvent.click(themeBtn);
    expect(within(themeBtn).getByText("Light")).toBeDefined();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("enables SlideDrawer mode below 1024px (at 1023px / 900px) and disables it at 1024px", async () => {
    const { container } = renderShell(1024);

    await screen.findByRole("navigation", { name: "Primary navigation" });

    const app = container.querySelector(".app");
    expect(app).not.toBeNull();
    expect(app?.classList.contains("app-drawer")).toBe(false);
    expect(app?.getAttribute("data-drawer")).toBeNull();
    expect(container.querySelector(".tb-drawer-btn")).toBeNull();
    expect(container.querySelector(".tb-brand")).toBeNull();

    // Shrink below 1024px -> drawer mode turns on
    act(() => {
      setViewportWidth(900);
    });

    await waitFor(() => {
      expect(app?.classList.contains("app-drawer")).toBe(true);
      expect(app?.getAttribute("data-drawer")).toBe("true");
    });

    const drawerBtn = container.querySelector(".tb-drawer-btn") as HTMLElement | null;
    const topBrand = container.querySelector(".tb-brand");
    expect(drawerBtn).not.toBeNull();
    expect(topBrand).not.toBeNull();

    if (!drawerBtn) return;
    fireEvent.click(drawerBtn);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("navigation", { name: "Primary navigation" })).toBeDefined();
    expect(within(dialog).getByRole("button", { name: "Language: English" })).toBeDefined();
    expect(within(dialog).getByRole("button", { name: "Switch theme" })).toBeDefined();
    expect(within(dialog).getByRole("button", { name: "Sign out" })).toBeDefined();

    // Widen back to 1024px -> drawer closes and drawer mode turns off
    act(() => {
      setViewportWidth(1024);
    });

    await waitFor(() => {
      expect(app?.classList.contains("app-drawer")).toBe(false);
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
