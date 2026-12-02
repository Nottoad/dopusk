import {
  createAdminSettingsResponse,
  createAdminSystemSummary,
  createAdminUser,
  createImportGroupPreviewItem,
  createImportGroupsPreviewResponse,
  createMeResponse,
  createOwnerPerson,
  createPersonSummary,
  createSecondPersonSummary,
  createSetupState,
  createSystemOwnersResponse,
} from "@dopusk/contract/testing";
import { formatTime } from "@dopusk/i18n";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CatalogImportSummaryStep } from "../src/features/catalog-import/CatalogImportSummaryStep";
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
  window.sessionStorage.clear();
});

afterAll(() => {
  mockServer.close();
});

function renderApp(initialPath: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    context: { productName: "dopusk" },
  });
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <I18nProvider initialLocale="en">
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return router;
}

const admin = createAdminUser({ id: "user-1", name: "Elena Sokolova", role: "admin" });
const colleague = createAdminUser({
  id: "user-2",
  name: "Oleg Kuznetsov",
  email: "oleg.kuznetsov@example.com",
  person: createSecondPersonSummary(),
  role: "user",
});

function mockPeopleStep(options: { users: unknown[]; systemType?: string }) {
  mockServer.use(
    http.get("*/api/me", () =>
      HttpResponse.json(createMeResponse({ role: "admin", person: createPersonSummary() })),
    ),
    http.get("*/api/admin/setup", () => HttpResponse.json(createSetupState())),
    http.get("*/api/admin/users", () =>
      HttpResponse.json({ items: options.users, nextCursor: null }),
    ),
    http.get("*/api/admin/systems", () =>
      HttpResponse.json({
        items: [
          createAdminSystemSummary({
            code: "main",
            name: "Main system",
            type: options.systemType ?? "keycloak",
            owners: [createOwnerPerson()],
          }),
        ],
      }),
    ),
  );
}

describe("initial setup: people and owners step", () => {
  it("tells who can sign in under the current rule and copies the panel address", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    mockPeopleStep({ users: [admin] });
    const base = createAdminSettingsResponse();
    mockServer.use(
      http.get("*/api/admin/settings", () =>
        HttpResponse.json({
          ...base,
          settings: {
            ...base.settings,
            registration: { mode: "domain", allowedDomains: ["example.org"] },
          },
        }),
      ),
    );
    renderApp("/admin/setup?step=people");

    await screen.findByText(
      "Nobody except you has signed in yet. Send a colleague the panel link: a member of an imported group, someone added by onboarding or anyone with an email in @example.org can sign in.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(window.location.origin));
  });

  it("reminds about the protected accounts after Make admin when a Keycloak system exists", async () => {
    mockPeopleStep({ users: [admin, colleague] });
    mockServer.use(
      http.post("*/api/admin/users/user-2/grant-admin", () =>
        HttpResponse.json({ ...colleague, role: "admin" }),
      ),
    );
    renderApp("/admin/setup?step=people");

    fireEvent.click(await screen.findByRole("button", { name: "Make admin" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make admin" }));

    await screen.findByText(
      "Oleg Kuznetsov is now an admin. Add their account to the protected accounts of the Keycloak service client: keycloak:setup --protect-only.",
    );
  });

  it("does not remind about protected accounts when no Keycloak system is configured", async () => {
    mockPeopleStep({ users: [admin, colleague], systemType: "gitlab" });
    mockServer.use(
      http.post("*/api/admin/users/user-2/grant-admin", () =>
        HttpResponse.json({ ...colleague, role: "admin" }),
      ),
    );
    renderApp("/admin/setup?step=people");

    fireEvent.click(await screen.findByRole("button", { name: "Make admin" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make admin" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.queryByText(/protected accounts/)).toBeNull();
  });

  it("refreshes the setup facts after making an admin, so the summary shows the new count", async () => {
    mockPeopleStep({ users: [admin, colleague] });
    let admins = 1;
    mockServer.use(
      http.get("*/api/admin/setup", () => HttpResponse.json(createSetupState({ admins }))),
      http.post("*/api/admin/users/user-2/grant-admin", () => {
        admins = 2;
        return HttpResponse.json({ ...colleague, role: "admin" });
      }),
    );
    renderApp("/admin/setup?step=people");

    fireEvent.click(await screen.findByRole("button", { name: "Make admin" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make admin" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    fireEvent.click(screen.getAllByRole("button", { name: "Continue" })[0] as HTMLElement);
    await screen.findByText(/Admins: 2 ·/);
  });

  it("asks before removing the last owner of a system", async () => {
    mockPeopleStep({ users: [admin] });
    const saved: unknown[] = [];
    mockServer.use(
      http.put("*/api/admin/systems/main/owners", async ({ request }) => {
        saved.push(await request.json());
        return HttpResponse.json(createSystemOwnersResponse({ systemCode: "main", owners: [] }));
      }),
    );
    renderApp("/admin/setup?step=people");

    fireEvent.click(await screen.findByRole("button", { name: "Remove owner: Oleg Kuznetsov" }));
    const dialog = await screen.findByRole("alertdialog");
    await within(dialog).findByText("Remove the last owner of Main system?");
    expect(saved).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Remove Oleg Kuznetsov" }));
    await waitFor(() => expect(saved).toEqual([{ personIds: [] }]));
  });
});

describe("initial setup: import step", () => {
  it("links to the import with a way back and explains a missing snapshot", async () => {
    mockServer.use(
      http.get("*/api/me", () => HttpResponse.json(createMeResponse({ role: "admin" }))),
      http.get("*/api/admin/setup", () =>
        HttpResponse.json(
          createSetupState({
            catalog: {
              entitlements: 3,
              notRequestable: 3,
              withoutOwners: 0,
              bySystem: [{ system: "keycloak", entitlements: 3 }],
            },
          }),
        ),
      ),
      http.get("*/api/admin/systems", () =>
        HttpResponse.json({
          items: [
            createAdminSystemSummary({ code: "keycloak", name: "Keycloak" }),
            createAdminSystemSummary({
              code: "gitlab",
              name: "GitLab",
              type: "gitlab",
              snapshotAt: null,
              snapshotMissing: true,
            }),
          ],
        }),
      ),
      http.get("*/api/admin/catalog/import/preview", () =>
        HttpResponse.json(
          createImportGroupsPreviewResponse({
            groups: [
              createImportGroupPreviewItem({ path: "/a", name: "A", state: "new" }),
              createImportGroupPreviewItem({ path: "/b", name: "B", state: "new" }),
              createImportGroupPreviewItem({ path: "/c", name: "C", state: "exists" }),
              createImportGroupPreviewItem({ path: "/d", name: "D", state: "excluded" }),
            ],
          }),
        ),
      ),
    );
    renderApp("/admin/setup?step=import");

    await screen.findByText("Groups in the snapshot: 3 · new: 2");
    expect(screen.getByText("In the catalog: 3")).toBeDefined();
    const row = screen.getByText("Groups in the snapshot: 3 · new: 2").closest(".setup-sys-main");
    expect(within(row as HTMLElement).getByText(/Data as of/)).toBeDefined();
    expect(screen.getByText(/data not received yet/)).toBeDefined();

    const href = screen.getByRole("link", { name: "Import: Keycloak" }).getAttribute("href");
    expect(href).toContain("/admin/import");
    expect(href).toContain("system=keycloak");
    expect(href).toContain("returnTo=setup");
    expect(screen.queryByRole("link", { name: "Import: GitLab" })).toBeNull();
  });
});

describe("initial setup: snapshot stamp comes from the preview response", () => {
  function mockImport(groups: ReturnType<typeof createImportGroupPreviewItem>[]) {
    mockServer.use(
      http.get("*/api/me", () => HttpResponse.json(createMeResponse({ role: "admin" }))),
      http.get("*/api/admin/setup", () => HttpResponse.json(createSetupState())),
      http.get("*/api/admin/systems", () =>
        HttpResponse.json({
          items: [
            createAdminSystemSummary({
              code: "keycloak",
              name: "Keycloak",
              snapshotAt: "2026-11-27T01:00:00Z",
            }),
          ],
        }),
      ),
      http.get("*/api/admin/catalog/import/preview", () =>
        HttpResponse.json(
          createImportGroupsPreviewResponse({ snapshotAt: "2026-11-27T12:40:00Z", groups }),
        ),
      ),
    );
  }

  it("shows the preview time when there are no groups", async () => {
    mockImport([]);
    renderApp("/admin/setup?step=import");

    const empty = await screen.findByText(/No groups to import in the snapshot/);
    const row = empty.closest(".setup-sys-main") as HTMLElement;
    expect(within(row).getByText(/Data as of/).textContent).toContain(
      formatTime("2026-11-27T12:40:00Z", "en"),
    );
  });

  it("shows the preview time, not the systems list time, when every group is excluded", async () => {
    mockImport([createImportGroupPreviewItem({ path: "/d", name: "D", state: "excluded" })]);
    renderApp("/admin/setup?step=import");

    const empty = await screen.findByText(/No groups to import in the snapshot/);
    const row = empty.closest(".setup-sys-main") as HTMLElement;
    const stamp = within(row).getByText(/Data as of/).textContent ?? "";
    expect(stamp).toContain(formatTime("2026-11-27T12:40:00Z", "en"));
    expect(stamp).not.toContain(formatTime("2026-11-27T01:00:00Z", "en"));
  });

  it("shows the preview time, not the systems list time, next to the groups", async () => {
    mockImport([createImportGroupPreviewItem({ path: "/a", name: "A", state: "new" })]);
    renderApp("/admin/setup?step=import");

    const facts = await screen.findByText("Groups in the snapshot: 1 · new: 1");
    const row = facts.closest(".setup-sys-main") as HTMLElement;
    const stamp = within(row).getByText(/Data as of/).textContent ?? "";
    expect(stamp).toContain(formatTime("2026-11-27T12:40:00Z", "en"));
    expect(stamp).not.toContain(formatTime("2026-11-27T01:00:00Z", "en"));
  });
});

describe("initial setup: facts stay current while moving between steps", () => {
  it("refetches the setup facts when the import step opens after the catalog changed", async () => {
    let entitlements = 0;
    let setupRequests = 0;
    mockServer.use(
      http.get("*/api/me", () => HttpResponse.json(createMeResponse({ role: "admin" }))),
      http.get("*/api/admin/setup", () => {
        setupRequests += 1;
        return HttpResponse.json(
          createSetupState({
            catalog: {
              entitlements,
              notRequestable: 0,
              withoutOwners: 0,
              bySystem: [{ system: "keycloak", entitlements }],
            },
          }),
        );
      }),
      http.get("*/api/admin/systems", () =>
        HttpResponse.json({ items: [createAdminSystemSummary({ code: "keycloak" })] }),
      ),
      http.get("*/api/admin/catalog/import/preview", () =>
        HttpResponse.json(createImportGroupsPreviewResponse({ groups: [] })),
      ),
    );
    const router = renderApp("/admin/setup?step=systems");
    await waitFor(() => expect(setupRequests).toBeGreaterThan(0));

    entitlements = 5;
    await router.navigate({ to: "/admin/setup", search: { step: "import" } });
    await screen.findByText("In the catalog: 5");
  });
});

describe("initial setup: way back from the import", () => {
  function renderSummary(returnToSetup: boolean) {
    const root = createRootRoute({
      component: () => (
        <CatalogImportSummaryStep
          report={{
            systemCode: "keycloak",
            systemName: "Keycloak",
            groupsReport: { created: 2, skipped: 0, disappeared: [] },
            entitlementNames: {},
          }}
          returnToSetup={returnToSetup}
          onStartOver={() => {}}
        />
      ),
    });
    const router = createRouter({
      routeTree: root,
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    render(
      <I18nProvider initialLocale="en">
        <RouterProvider router={router} />
      </I18nProvider>,
    );
  }

  it("offers the link back to initial setup only when the import started there", async () => {
    renderSummary(true);
    const link = await screen.findByRole("link", { name: "Back to initial setup" });
    expect(link.getAttribute("href")).toContain("/admin/setup");
    expect(link.getAttribute("href")).toContain("step=import");
    cleanup();

    renderSummary(false);
    await screen.findByRole("link", { name: "Open drafts" });
    expect(screen.queryByRole("link", { name: "Back to initial setup" })).toBeNull();
  });
});
