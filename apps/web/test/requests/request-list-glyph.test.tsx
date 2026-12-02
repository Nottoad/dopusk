import type { RequestListItem } from "@dopusk/contract";
import {
  createGitLabSystemRef,
  createMeResponse,
  createRequestListItem,
  createSecondPersonSummary,
  createSystemSummaryRef,
} from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { I18nProvider } from "../../src/lib/i18n";
import { createQueryClient } from "../../src/lib/query";
import { mockServer } from "../../src/mocks/server";
import { routeTree } from "../../src/routeTree.gen";

beforeAll(() => mockServer.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterAll(() => mockServer.close());

async function renderRequestsList(items: RequestListItem[], locale: "en" | "ru" = "en") {
  const me = createMeResponse({ locale });
  mockServer.use(
    http.get("*/api/me", () => HttpResponse.json(me)),
    http.get("*/api/requests", () => HttpResponse.json({ items, nextCursor: null })),
  );

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/requests?tab=all"] }),
    context: { productName: "dopusk" },
  });
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <I18nProvider initialLocale={locale}>
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );

  await screen.findByRole("table");
}

describe("requests list system glyph", () => {
  it("shows a single system glyph, stacked glyphs for multiple systems, +N for >2, and person icons for onboarding/offboarding", async () => {
    const keycloak = createSystemSummaryRef();
    const gitlab = createGitLabSystemRef();
    const recipient = createSecondPersonSummary();

    await renderRequestsList([
      createRequestListItem({
        id: 201,
        kind: "access",
        beneficiary: recipient,
        systems: [keycloak],
        systemsCount: 1,
      }),
      createRequestListItem({
        id: 202,
        kind: "access",
        beneficiary: recipient,
        systems: [keycloak, gitlab],
        systemsCount: 2,
      }),
      createRequestListItem({
        id: 203,
        kind: "access",
        beneficiary: recipient,
        systems: [keycloak, gitlab],
        systemsCount: 4,
      }),
      createRequestListItem({
        id: 204,
        kind: "onboarding",
        beneficiary: recipient,
        systems: [keycloak],
        systemsCount: 1,
      }),
      createRequestListItem({
        id: 205,
        kind: "offboarding",
        beneficiary: recipient,
        itemsCount: 0,
      }),
    ]);

    const getNumberCell = (num: string) => {
      const link = screen.getByRole("link", { name: new RegExp(num) });
      const cell = link.closest("td");
      if (!cell) throw new Error(`Missing table cell for ${num}`);
      return cell;
    };

    const singleCell = getNumberCell("0201");
    expect(singleCell.querySelectorAll(".sys")).toHaveLength(1);
    expect(singleCell.querySelector(".sys.s")).toBeNull();
    expect(singleCell.querySelector(".av")).toBeNull();
    expect(singleCell.querySelector(".request-anchor")?.getAttribute("title")).toBe("Keycloak");

    const pairCell = getNumberCell("0202");
    expect(pairCell.querySelectorAll(".sys.s")).toHaveLength(2);
    expect(pairCell.querySelector(".request-anchor-more")).toBeNull();
    expect(pairCell.querySelector(".av")).toBeNull();
    expect(pairCell.querySelector(".request-anchor")?.getAttribute("title")).toBe(
      "Keycloak, GitLab",
    );

    const overflowCell = getNumberCell("0203");
    expect(overflowCell.querySelectorAll(".sys.s")).toHaveLength(2);
    expect(within(overflowCell).getByText("+2")).toBeDefined();
    expect(overflowCell.querySelector(".request-anchor")?.getAttribute("title")).toBe(
      "Keycloak, GitLab and 2 more",
    );

    const onboardingCell = getNumberCell("0204");
    expect(onboardingCell.querySelector(".sys")).not.toBeNull();
    expect(onboardingCell.querySelector(".av")).toBeNull();
    expect(onboardingCell.querySelector(".request-anchor")?.getAttribute("title")).toBe(
      "Onboarding",
    );
    const onboardingSvg = onboardingCell.querySelector(".sys svg");
    expect(onboardingSvg).not.toBeNull();
    expect(onboardingSvg?.querySelector("circle")).not.toBeNull();
    const onboardingPath = onboardingSvg?.querySelector("path")?.getAttribute("d") ?? "";
    expect(onboardingPath).toContain("M12 6V10");
    expect(onboardingPath).toContain("M10 8H14");

    const offboardingCell = getNumberCell("0205");
    expect(offboardingCell.querySelector(".sys")).not.toBeNull();
    expect(offboardingCell.querySelector(".av")).toBeNull();
    expect(offboardingCell.querySelector(".request-anchor")?.getAttribute("title")).toBe(
      "Offboarding",
    );
    const offboardingSvg = offboardingCell.querySelector(".sys svg");
    expect(offboardingSvg).not.toBeNull();
    expect(offboardingSvg?.querySelector("circle")).not.toBeNull();
    const offboardingPath = offboardingSvg?.querySelector("path")?.getAttribute("d") ?? "";
    expect(offboardingPath).toContain("M10 8H14");
    expect(offboardingPath).not.toContain("M12 6V10");
    expect(offboardingPath).not.toBe(onboardingPath);
  });

  it("falls back to recipient avatar when optional systems fields are omitted", async () => {
    const recipient = createSecondPersonSummary();
    await renderRequestsList([
      createRequestListItem({
        id: 210,
        kind: "access",
        beneficiary: recipient,
        systems: undefined,
        systemsCount: undefined,
      }),
    ]);

    const link = screen.getByRole("link", { name: /0210/ });
    const cell = link.closest("td");
    if (!cell) throw new Error("Missing table cell for 0210");
    expect(cell.querySelector(".av")).not.toBeNull();
    expect(cell.querySelector(".sys")).toBeNull();
  });
});
