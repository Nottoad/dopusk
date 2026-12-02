import { createAdminSystemSummary, createMeResponse } from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { I18nProvider } from "../../src/lib/i18n";
import { createQueryClient } from "../../src/lib/query";
import { resetMockState } from "../../src/mocks/controller";
import { mockServer } from "../../src/mocks/server";
import { routeTree } from "../../src/routeTree.gen";

const SECRET_FIXTURE = "fixture-not-a-real-secret";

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

function renderSystemDetail(connection: Record<string, unknown>) {
  mockServer.use(
    http.get("*/api/me", () => HttpResponse.json(createMeResponse({ role: "admin" }))),
    http.get("*/api/admin/systems", () =>
      HttpResponse.json({ items: [createAdminSystemSummary({ connection })] }),
    ),
  );

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/systems/keycloak"] }),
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

function rowValue(panel: HTMLElement, label: string): HTMLElement {
  const term = within(panel).getByText(label);
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement)) {
    throw new Error(`No value rendered for "${label}"`);
  }
  return value;
}

describe("System detail: connection parameters", () => {
  it("renders parameters as a labelled list and hides secret fields", async () => {
    renderSystemDetail({
      baseUrl: "https://idp.example.com",
      realm: "main",
      clientId: "dopusk",
      clientSecret: SECRET_FIXTURE,
      scope: { usernamePrefix: "dopusk-", password: SECRET_FIXTURE },
      customFlag: "visible-value",
    });

    const heading = await screen.findByRole("heading", { name: "Connection" });
    const panel = heading.closest("section");
    if (!(panel instanceof HTMLElement)) {
      throw new Error("Connection panel not found");
    }
    const connection = within(panel);

    expect(connection.getByText("Keycloak")).toBeTruthy();
    expect(connection.queryByText("keycloak")).toBeNull();

    expect(connection.getByRole("link", { name: "https://idp.example.com" })).toBeTruthy();
    expect(within(rowValue(panel, "Realm")).getByText("main")).toBeTruthy();
    expect(within(rowValue(panel, "Client")).getByText("dopusk")).toBeTruthy();
    expect(within(rowValue(panel, "Login prefix")).getByText("dopusk-")).toBeTruthy();
    expect(within(rowValue(panel, "customFlag")).getByText("visible-value")).toBeTruthy();

    expect(screen.queryByText(SECRET_FIXTURE)).toBeNull();
    expect(connection.queryByText("clientSecret")).toBeNull();
    expect(connection.queryByText("password")).toBeNull();
  });
});
