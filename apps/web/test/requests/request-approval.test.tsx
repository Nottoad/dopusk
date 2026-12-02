import type { ItemDecisionBody, RequestDetail } from "@dopusk/contract";
import {
  createItemDecisionResponse,
  createRequestDetail,
  createRequestItemDetail,
} from "@dopusk/contract/testing";
import { createTranslator } from "@dopusk/i18n";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { I18nProvider } from "../../src/lib/i18n";
import { createQueryClient } from "../../src/lib/query";
import { mockServer } from "../../src/mocks/server";
import { routeTree } from "../../src/routeTree.gen";

const t = createTranslator("en");

beforeAll(() => mockServer.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterAll(() => mockServer.close());

function renderRequest(detail: RequestDetail) {
  mockServer.use(http.get("*/api/requests/:id", () => HttpResponse.json(detail)));
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/requests/${detail.id}`] }),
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

describe("request approval", () => {
  it.each([0, 1])("hides Approve all with %i actionable items", async (count) => {
    renderRequest(
      createRequestDetail({
        items: [
          createRequestItemDetail({ id: 501, canDecide: count === 1 }),
          createRequestItemDetail({ id: 502, canDecide: false }),
        ],
      }),
    );

    await screen.findByRole("heading", { name: t("requests.nowTitle") });
    expect(screen.queryByRole("button", { name: t("requests.approveAll") })).toBeNull();
    if (count === 1) {
      const approve = screen.getAllByRole("button", { name: t("common.approve") })[0];
      if (!approve) throw new Error("Missing single-item approval button");
      fireEvent.click(approve);
      const dialog = await screen.findByRole("alertdialog");
      expect(within(dialog).getByLabelText(t("requests.dialogApproveComment"))).toBeDefined();
    }
  });

  it("keeps the single-item dialog and comment after a non-conflict refusal", async () => {
    const decisions: ItemDecisionBody[] = [];
    mockServer.use(
      http.post("*/api/request-items/:id/decision", async ({ request }) => {
        decisions.push((await request.json()) as ItemDecisionBody);
        if (decisions.length === 1) {
          return HttpResponse.json({ code: "forbidden", message: "Forbidden" }, { status: 403 });
        }
        return HttpResponse.json(createItemDecisionResponse());
      }),
    );
    renderRequest(createRequestDetail());

    await screen.findByRole("heading", { name: t("requests.nowTitle") });
    const approve = screen.getAllByRole("button", { name: t("common.approve") })[0];
    if (!approve) throw new Error("Missing single-item approval button");
    fireEvent.click(approve);
    const dialog = await screen.findByRole("alertdialog");
    const comment = "Approved for the workshop";
    const field = within(dialog).getByLabelText(t("requests.dialogApproveComment"));
    fireEvent.change(field, { target: { value: comment } });
    fireEvent.click(within(dialog).getByRole("button", { name: t("common.approve") }));

    await within(dialog).findByRole("alert");
    expect(screen.getByRole("alertdialog")).toBe(dialog);
    expect(field).toHaveProperty("value", comment);

    fireEvent.click(within(dialog).getByRole("button", { name: t("common.approve") }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(decisions).toEqual([
      { decision: "approved", comment },
      { decision: "approved", comment },
    ]);
  });

  it("sends one commented decision per eligible item and reports a partial outcome", async () => {
    const detail = createRequestDetail({
      items: [
        createRequestItemDetail({ id: 501 }),
        createRequestItemDetail({ id: 502, canDecide: false }),
        createRequestItemDetail({ id: 503, currentStep: 2, stepsTotal: 2 }),
      ],
    });
    const decisions: Array<{ id: number; body: ItemDecisionBody }> = [];
    mockServer.use(
      http.post("*/api/request-items/:id/decision", async ({ params, request }) => {
        const id = Number(params.id);
        decisions.push({ id, body: (await request.json()) as ItemDecisionBody });
        if (id === 503) {
          return HttpResponse.json(
            { code: "conflict", message: "Already decided" },
            { status: 409 },
          );
        }
        return HttpResponse.json(createItemDecisionResponse());
      }),
    );
    renderRequest(detail);

    fireEvent.click(await screen.findByRole("button", { name: t("requests.approveAll") }));
    const dialog = await screen.findByRole("alertdialog");
    expect(decisions).toEqual([]);
    fireEvent.change(within(dialog).getByLabelText(t("requests.dialogApproveComment")), {
      target: { value: "  Approved for the workshop  " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: t("requests.approveAll") }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(
        screen.getByText(t("approvals.bulkResultApproved", { ok: 1, total: 2 })),
      ).toBeDefined();
    });
    expect(decisions).toEqual([
      { id: 501, body: { decision: "approved", comment: "Approved for the workshop" } },
      { id: 503, body: { decision: "approved", comment: "Approved for the workshop" } },
    ]);
  });
});
