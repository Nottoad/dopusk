import type { RequestDetail } from "@dopusk/contract";
import {
  createGitLabSystemRef,
  createMeResponse,
  createRequestDetail,
  createRequestItemDetail,
  createSecondPersonSummary,
} from "@dopusk/contract/testing";
import { createTranslator, getReasonText } from "@dopusk/i18n";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

async function renderDetail(detail: RequestDetail, locale: "en" | "ru" = "en") {
  const me = createMeResponse({ locale });
  mockServer.use(
    http.get("*/api/me", () => HttpResponse.json(me)),
    http.get("*/api/requests/:id", () => HttpResponse.json(detail)),
  );
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/requests/${detail.id}`] }),
    context: { productName: "dopusk" },
  });
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <I18nProvider initialLocale={locale}>
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: locale === "ru" ? "Позиции" : "Items" });
}

describe("request detail stage details", () => {
  it("displays role, grant outcome, attempts, retry reason, and escalation in the rendered request page", async () => {
    const actor = createSecondPersonSummary();
    const gitlab = createGitLabSystemRef();
    const submittedAt = "2026-11-27T12:30:00Z";
    const decidedAt = "2026-11-27T12:40:00Z";
    const base = createRequestDetail({ id: 214, status: "in_progress", canCancel: false });
    const baseItem = base.items[0];
    if (!baseItem) throw new Error("Missing base request item");

    const detail: RequestDetail = {
      ...base,
      items: [
        createRequestItemDetail({
          id: 601,
          status: "pending",
          canCancel: false,
          canDecide: false,
          currentApprovers: {
            kind: "admins",
            people: [actor],
            escalation: "no_other_owner",
          },
          timeline: [
            { stage: "submitted", at: submittedAt, actor: base.author },
            {
              stage: "awaiting_approval",
              step: 1,
              stepsTotal: 1,
              approvers: { kind: "admins", people: [actor], escalation: "no_other_owner" },
            },
          ],
        }),
        createRequestItemDetail({
          id: 602,
          entitlement: {
            ...baseItem.entitlement,
            id: 11,
            code: "reader",
            name: "Reader",
            system: gitlab,
          },
          status: "provisioned",
          canCancel: false,
          canDecide: false,
          decisions: [{ step: 1, approver: actor, decision: "approved", decidedAt }],
          timeline: [
            { stage: "submitted", at: submittedAt, actor: base.author },
            {
              stage: "approved",
              step: 1,
              at: decidedAt,
              actor,
              role: "admin",
              escalation: "no_other_owner",
            },
            { stage: "provisioning", at: decidedAt, attempts: 1 },
            { stage: "provisioned", at: decidedAt, outcome: "already" },
          ],
        }),
        createRequestItemDetail({
          id: 603,
          entitlement: {
            ...baseItem.entitlement,
            id: 12,
            code: "editor",
            name: "Editor",
            system: gitlab,
          },
          status: "failed",
          canCancel: false,
          canDecide: false,
          decisions: [{ step: 1, approver: actor, decision: "approved", decidedAt }],
          timeline: [
            { stage: "submitted", at: submittedAt, actor: base.author },
            { stage: "approved", step: 1, at: decidedAt, actor, role: "owner" },
            { stage: "provisioning", at: decidedAt, attempts: 2 },
            { stage: "failed", at: decidedAt, attempts: 2, reason: "group_missing" },
          ],
        }),
        createRequestItemDetail({
          id: 604,
          entitlement: {
            ...baseItem.entitlement,
            id: 13,
            code: "reporter",
            name: "Reporter",
            system: gitlab,
          },
          status: "approved",
          canCancel: false,
          canDecide: false,
          decisions: [{ step: 1, approver: actor, decision: "approved", decidedAt }],
          timeline: [
            { stage: "submitted", at: submittedAt, actor: base.author },
            { stage: "approved", step: 1, at: decidedAt, actor, role: "systemOwner" },
            { stage: "provisioning", at: decidedAt, attempts: 2, reason: "account_missing" },
          ],
        }),
      ],
    };

    await renderDetail(detail, "en");

    expect(
      screen.getByText("No other access owner can approve; sent to the next approvers"),
    ).toBeDefined();

    // Expand all non-failed items so every timeline is in the DOM
    fireEvent.click(screen.getByRole("button", { name: "Expand: Grafana Editor" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand: Reader" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand: Reporter" }));

    const timelines = screen.getAllByRole("list", { name: "Item stages" });
    expect(timelines).toHaveLength(4);
    const [pendingList, provisionedList, failedList, retryingList] = timelines;
    if (!pendingList || !provisionedList || !failedList || !retryingList) {
      throw new Error("Expected four item timelines");
    }

    const enT = createTranslator("en");

    // 601 pending with escalation
    expect(within(pendingList).getByText(enT("reason.approval.no_other_owner"))).toBeDefined();

    // 602 provisioned with admin role, escalation, and outcome "already"
    expect(within(provisionedList).getByText(/admin/)).toBeDefined();
    expect(within(provisionedList).getByText(enT("reason.approval.no_other_owner"))).toBeDefined();
    expect(within(provisionedList).getByText(/already present/)).toBeDefined();

    // 603 failed (expanded by default) with owner role and 2 attempts
    expect(within(failedList).getByText(/access owner/)).toBeDefined();
    expect(within(failedList).getByText(/2 attempts/)).toBeDefined();

    // 604 retrying with systemOwner role, attempt 2, and coded connector reason
    expect(within(retryingList).getByText(/system owner/)).toBeDefined();
    expect(within(retryingList).getByText(/attempt 2/)).toBeDefined();
    expect(
      within(retryingList).getByText(
        new RegExp(getReasonText("en", "connector", "account_missing")),
      ),
    ).toBeDefined();
  });

  it("keeps the item view clean when all optional timeline and escalation fields are absent", async () => {
    const actor = createSecondPersonSummary();
    const submittedAt = "2026-11-27T12:30:00Z";
    const decidedAt = "2026-11-27T12:40:00Z";
    const base = createRequestDetail({ id: 215, status: "completed", canCancel: false });

    await renderDetail(
      {
        ...base,
        items: [
          createRequestItemDetail({
            id: 701,
            status: "provisioned",
            canCancel: false,
            canDecide: false,
            currentApprovers: undefined,
            decisions: [{ step: 1, approver: actor, decision: "approved", decidedAt }],
            timeline: [
              { stage: "submitted", at: submittedAt, actor: base.author },
              { stage: "approved", step: 1, at: decidedAt, actor },
              { stage: "provisioned", at: decidedAt },
            ],
          }),
        ],
      },
      "en",
    );

    const timeline = screen.getByRole("list", { name: "Item stages" });
    expect(timeline.textContent).not.toContain("Escalated");
    expect(timeline.textContent).not.toContain("added");
    expect(timeline.textContent).not.toContain("already present");
    expect(timeline.textContent).not.toContain("attempt");
    expect(timeline.textContent).not.toContain("access owner");
    expect(timeline.textContent).not.toContain("system owner");
  });
});
