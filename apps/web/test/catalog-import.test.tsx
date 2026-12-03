import { type ImportGroupsApplyBody, importGroupsApplyBodySchema } from "@dopusk/contract";
import {
  createAdminSystemSummary,
  createImportGroupPreviewItem,
  createImportGroupsPreviewResponse,
  createMeResponse,
} from "@dopusk/contract/testing";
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

  it("uses the suggested level and lets the admin choose a level for each GitLab object", async () => {
    const group = "group:team";
    const project = "project:team/app";
    const submissions: ImportGroupsApplyBody[] = [];
    mockServer.use(
      http.get("*/api/me", () => HttpResponse.json(createMeResponse({ role: "admin" }))),
      http.get("*/api/admin/systems", () =>
        HttpResponse.json({
          items: [createAdminSystemSummary({ code: "gitlab", name: "GitLab", type: "gitlab" })],
        }),
      ),
      http.get("*/api/admin/catalog/import/preview", () =>
        HttpResponse.json(
          createImportGroupsPreviewResponse({
            system: "gitlab",
            groups: [
              createImportGroupPreviewItem({
                path: group,
                name: "Team",
                roles: [],
                suggestedAccessLevel: "developer",
              }),
              createImportGroupPreviewItem({
                path: project,
                name: "App",
                roles: [],
                members: 0,
                suggestedAccessLevel: null,
              }),
            ],
          }),
        ),
      ),
      http.post("*/api/admin/catalog/import/apply", async ({ request }) => {
        submissions.push(importGroupsApplyBodySchema.parse(await request.json()));
        return HttpResponse.json({ created: 2, skipped: 0, disappeared: [] });
      }),
      ...createCatalogAdminDevHandlers(),
    );

    const history = createMemoryHistory({ initialEntries: ["/admin/import?system=gitlab"] });
    const router = createRouter({ routeTree, history, context: { productName: "dopusk" } });
    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <I18nProvider initialLocale="en">
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>,
    );

    const groupLevel = await screen.findByRole<HTMLSelectElement>("combobox", {
      name: "Access level for Team",
    });
    const projectLevel = screen.getByRole<HTMLSelectElement>("combobox", {
      name: "Access level for App",
    });
    expect(groupLevel.value).toBe("developer");
    expect(projectLevel.value).toBe("");
    const projectSelection = within(
      screen.getByRole("row", { name: /project:team\/app/ }),
    ).getByRole<HTMLInputElement>("checkbox");
    expect(projectSelection.checked).toBe(false);
    fireEvent.click(projectSelection);
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await screen.findByText("Choose an access level for every selected GitLab group or project.");
    expect(submissions).toEqual([]);

    groupLevel.focus();
    fireEvent.change(groupLevel, { target: { value: "maintainer" } });
    expect(document.activeElement).toBe(groupLevel);
    fireEvent.change(projectLevel, { target: { value: "reporter" } });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() =>
      expect(submissions).toEqual([
        {
          system: "gitlab",
          paths: [group, project],
          accessLevels: { [group]: "maintainer", [project]: "reporter" },
        },
      ]),
    );
  });
});

describe("@dopusk/web catalog-import members step", () => {
  it("renders level_not_allowed alongside other orphan reasons in preview and summary", async () => {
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
        reason: "level_not_allowed" as const,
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
    expect(within(differentLevelRow).getByText("Access level not allowed")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Import members" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Import members" }));

    const summaryDifferentLevelRow = await screen.findByRole("row", { name: /maria\.owner/ });
    expect(within(summaryDifferentLevelRow).getByText("Access level not allowed")).toBeDefined();
  });
});
