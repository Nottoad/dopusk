import { importGroupsApplyBodySchema } from "@dopusk/contract";
import { createMeResponse } from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { I18nProvider } from "../src/lib/i18n";
import { createQueryClient } from "../src/lib/query";
import { createCatalogAdminDevHandlers } from "../src/mocks/catalogAdmin";
import { resetMockState } from "../src/mocks/controller";
import { mockServer } from "../src/mocks/server";
import { routeTree } from "../src/routeTree.gen";

const SKIPPED_REASON =
  "Not imported: the group has a forbidden role. Remove the role in the system or add the group to the exclusion list.";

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

describe("@dopusk/web catalog-import groups step", () => {
  it("shows the skip reason on a skipped group and leaves it out of apply", async () => {
    const appliedPaths: string[][] = [];
    mockServer.use(
      http.get("*/api/me", () =>
        HttpResponse.json(createMeResponse({ role: "admin", owns: [], adminCount: 2 })),
      ),
      http.post("*/api/admin/catalog/import/apply", async ({ request }) => {
        const body = importGroupsApplyBodySchema.parse(await request.json());
        appliedPaths.push(body.paths);
        return HttpResponse.json({ created: body.paths.length, skipped: 0, disappeared: [] });
      }),
      ...createCatalogAdminDevHandlers(),
    );

    const history = createMemoryHistory({ initialEntries: ["/admin/import"] });
    const router = createRouter({ routeTree, history, context: { productName: "dopusk" } });
    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <I18nProvider initialLocale="en">
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>,
    );

    const skippedRow = await screen.findByRole("row", { name: /Platform Owners/ });
    const selectableRow = screen.getByRole("row", { name: /Billing Viewers/ });

    expect(within(skippedRow).getByText("New")).toBeDefined();
    expect(within(skippedRow).getByText(SKIPPED_REASON)).toBeDefined();
    expect(within(skippedRow).queryByRole("checkbox")).toBeNull();
    expect(within(selectableRow).getByRole("checkbox")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await waitFor(() => expect(appliedPaths).toHaveLength(1));
    expect(appliedPaths[0]).toContain("/billing/viewers");
    expect(appliedPaths[0]).not.toContain("/platform/owners");
  });
});

describe("@dopusk/web catalog-import members step", () => {
  it("renders different_level alongside other orphan reasons in preview and summary", async () => {
    const orphans = [
      {
        entitlementId: 11,
        externalId: "gl-101",
        login: "dmitry.contractor",
        reason: "no_email" as const,
      },
      {
        entitlementId: 11,
        externalId: "gl-102",
        login: "legacy.bot",
        reason: "disabled" as const,
      },
      {
        entitlementId: 11,
        externalId: "gl-103",
        login: "maria.owner",
        reason: "different_level" as const,
      },
    ];

    mockServer.use(
      http.get("*/api/me", () =>
        HttpResponse.json(createMeResponse({ role: "admin", owns: [], adminCount: 2 })),
      ),
      http.get("*/api/admin/catalog/import/members/preview", () =>
        HttpResponse.json({
          snapshotAt: "2026-12-01T10:00:00.000Z",
          snapshotMissing: false,
          grants: [
            {
              entitlementId: 11,
              entitlementName: "Core Repository",
              count: 4,
              perpetual: false,
              defaultDays: 30,
            },
          ],
          orphans,
          termRange: { perpetualCount: 0, minDays: 30, maxDays: 30 },
        }),
      ),
      http.post("*/api/admin/catalog/import/members/apply", () =>
        HttpResponse.json({
          created: 4,
          skipped: 0,
          byEntitlement: [{ entitlementId: 11, created: 4, skipped: 0 }],
          orphans,
          emptyEntitlements: [],
        }),
      ),
      ...createCatalogAdminDevHandlers(),
    );

    const history = createMemoryHistory({
      initialEntries: ["/admin/import?step=members&system=gitlab&entitlement=11"],
    });
    const router = createRouter({ routeTree, history, context: { productName: "dopusk" } });
    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <I18nProvider initialLocale="en">
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>,
    );

    const noEmailRow = await screen.findByRole("row", { name: /dmitry\.contractor/ });
    const disabledRow = screen.getByRole("row", { name: /legacy\.bot/ });
    const differentLevelRow = screen.getByRole("row", { name: /maria\.owner/ });

    expect(within(noEmailRow).getByText("No email")).toBeDefined();
    expect(within(disabledRow).getByText("Disabled in source")).toBeDefined();
    expect(within(differentLevelRow).getByText("Different access level")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Import members" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Import members" }));

    const summaryDifferentLevelRow = await screen.findByRole("row", { name: /maria\.owner/ });
    expect(within(summaryDifferentLevelRow).getByText("Different access level")).toBeDefined();
  });
});
