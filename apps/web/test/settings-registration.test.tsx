import { createAdminSettingsResponse, createMeResponse } from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
});

afterAll(() => {
  mockServer.close();
});

describe("Settings: sign-in domains", () => {
  it("adds a normalized domain, refuses a bad one and counts the unsaved change", async () => {
    const me = createMeResponse({ role: "admin" });
    const settings = createAdminSettingsResponse({
      settings: {
        ...createAdminSettingsResponse().settings,
        registration: { mode: "domain", allowedDomains: ["example.com"] },
      },
    });
    mockServer.use(
      http.get("*/api/me", () => HttpResponse.json(me)),
      http.get("*/api/admin/settings", () => HttpResponse.json(settings)),
    );

    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/admin/settings"] }),
      context: { productName: "dopusk" },
    });
    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <I18nProvider initialLocale="en">
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>,
    );

    await screen.findByText("Who can sign in for the first time");
    expect(screen.getByRole("button", { name: "Remove domain example.com" })).toBeTruthy();

    const input = screen.getByLabelText("New domain");
    fireEvent.change(input, { target: { value: "a@example.org" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await screen.findByText("Enter a domain like example.com: no @, spaces or *");

    fireEvent.change(input, { target: { value: " Mail.Example.ORG " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByRole("button", { name: "Remove domain mail.example.org" });
    await screen.findByText("Unsaved changes: 1");

    fireEvent.click(screen.getByRole("button", { name: "Remove domain mail.example.org" }));
    await screen.findByText(/Rules for the whole installation\.\s+Changes take effect/);
  });

  it("keeps the save dialog free of inline sizes and shows long domains", async () => {
    const me = createMeResponse({ role: "admin" });
    const settings = createAdminSettingsResponse({
      settings: {
        ...createAdminSettingsResponse().settings,
        registration: { mode: "domain", allowedDomains: ["example.com"] },
      },
    });
    mockServer.use(
      http.get("*/api/me", () => HttpResponse.json(me)),
      http.get("*/api/admin/settings", () => HttpResponse.json(settings)),
    );

    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/admin/settings"] }),
      context: { productName: "dopusk" },
    });
    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <I18nProvider initialLocale="en">
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>,
    );

    await screen.findByText("Who can sign in for the first time");
    const longDomain = `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.com`;
    const input = screen.getByLabelText("New domain");
    fireEvent.change(input, { target: { value: longDomain } });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByRole("button", { name: `Remove domain ${longDomain}` });

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("alertdialog");

    const stack = dialog.querySelector(".dialog-stack");
    expect(stack).not.toBeNull();
    expect(stack?.querySelector("table")).not.toBeNull();
    expect(stack?.textContent).toContain(longDomain);
    expect(dialog.querySelector("[style]")).toBeNull();
    for (const selector of [".setting-stack", ".setting-inline", ".setting-stack-tight"]) {
      expect(document.querySelector(selector)).not.toBeNull();
      expect(document.querySelector(`${selector}[style]`)).toBeNull();
    }
  });
});
