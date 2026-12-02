import {
  createApprovalQueueItem,
  createApprovalsListResponse,
  createDecidedApprovalItem,
  createMeResponse,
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

function renderApprovals(path: string, stepsTotal: 1 | 2) {
  const baseItem = createApprovalQueueItem();
  const item = createApprovalQueueItem({
    stepsTotal,
    entitlement: { ...baseItem.entitlement, approvalClass: "privileged" },
  });
  mockServer.use(
    http.get("*/api/me", () =>
      HttpResponse.json(createMeResponse({ role: "admin", locale: "en" })),
    ),
    http.get("*/api/approvals", () =>
      HttpResponse.json(createApprovalsListResponse({ items: [item] })),
    ),
    http.get("*/api/approvals/decided", () =>
      HttpResponse.json({ items: [createDecidedApprovalItem({ item })], nextCursor: null }),
    ),
  );

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { productName: "dopusk" },
  });

  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <I18nProvider initialLocale="en">
        <ToastProvider closeLabel="Close">
          <RouterProvider router={router} />
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

it.each([1, 2] as const)(
  "uses the queued privileged item's %i approval steps in the hint",
  async (stepsTotal) => {
    renderApprovals("/approvals", stepsTotal);

    await screen.findByText("Grafana Editor");
    const hint = screen.getByText(/^A comment is required to reject\./);
    expect(hint.textContent?.includes("two different admins")).toBe(stepsTotal === 2);
  },
);

it("does not imply another approval for a decided one-step privileged item", async () => {
  renderApprovals("/approvals?tab=decided", 1);

  await screen.findByText("Grafana Editor");
  const hint = screen.getByText(/^Decisions are final\./);
  expect(hint.textContent).not.toContain("second approval");
});
