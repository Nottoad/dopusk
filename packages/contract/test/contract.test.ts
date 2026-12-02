import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";
import { treaty } from "@elysiajs/eden";
import { checkContractConsistency, checkOpenApiSnapshot } from "../scripts/contract-check";
import {
  type App,
  createApp,
  errorEnvelopeSchema,
  NOT_IMPLEMENTED_ENVELOPE,
  ROUTES,
  requestItemDetailSchema,
  type TimelineStep,
} from "../src/index";
import { createRequestItemDetail, createSecondPersonSummary, MOCK_NOW } from "../testing";

const PKG_DIR = resolve(import.meta.dir, "..");
const ROOT_DIR = resolve(PKG_DIR, "../..");

function materializePath(path: string): string {
  if (path === "/api/auth/*") return "/api/auth/session";
  return path
    .replaceAll(":code", "gitlab")
    .replaceAll(":requestId", "1")
    .replaceAll(":id", path.includes("/admin/users/") ? "user-1" : "1");
}

function defaultQueryFor(path: string): string {
  if (path === "/api/admin/catalog/import/preview") return "?system=gitlab";
  if (path === "/api/admin/catalog/import/members/preview") return "?entitlement=1";
  return "";
}

function defaultBodyFor(method: string, path: string): unknown {
  if (method === "GET" || method === "DELETE" || method === "*") return undefined;
  switch (path) {
    case "/api/me":
      return { locale: "en" };
    case "/api/admin/entitlements":
      return {
        system: "keycloak",
        code: "dev-group",
        name: "Dev Group",
        externalRef: { object: "/dev" },
        approvalClass: "standard",
        termPolicy: "class",
        isRequestable: true,
        reconcileMode: "observe",
      };
    case "/api/admin/entitlements/:id":
      return { revision: 1 };
    case "/api/admin/entitlements/:id/retire":
    case "/api/admin/entitlements/:id/restore":
      return { revision: 1 };
    case "/api/admin/entitlements/:id/owners":
    case "/api/admin/systems/:code/owners":
      return { personIds: [1] };
    case "/api/requests":
      return { items: [{ entitlementId: 1, perpetual: true }] };
    case "/api/requests/:id/cancel":
    case "/api/request-items/:id/cancel":
    case "/api/grants/:id/revoke":
      return {};
    case "/api/request-items/:id/decision":
      return { decision: "approved" };
    case "/api/grants/:id/extend":
      return { requestedUntil: "2027-01-01T00:00:00Z" };
    case "/api/admin/people/:id":
      return { title: "Engineer" };
    case "/api/onboarding":
      return {
        login: "alex.miller",
        fullName: "Alex Miller",
        email: "alex.miller@example.com",
        kind: "employee",
        justification: "New hire",
        items: [{ entitlementId: 1, perpetual: true }],
      };
    case "/api/people/:id/offboard":
      return { justification: "Leaving company" };
    case "/api/admin/users/:id/ban":
      return { reason: "Policy violation" };
    case "/api/admin/users/:id/unban":
      return {};
    case "/api/admin/catalog/import/apply":
      return { system: "keycloak", paths: ["/devs"] };
    case "/api/admin/catalog/import/members/apply":
      return { entitlementIds: [1] };
    case "/api/external-accounts/:id/link":
      return { personId: 1 };
    case "/api/admin/settings":
      return { settings: { autoCancelDays: 14 }, revision: 1 };
    default:
      return undefined;
  }
}

describe("@dopusk/contract", () => {
  it("matches every route in docs/API.md and has no unregistered routes", () => {
    expect(checkContractConsistency(ROOT_DIR)).toEqual([]);
  });

  it("matches committed openapi.json snapshot", () => {
    expect(checkOpenApiSnapshot(resolve(PKG_DIR, "openapi.json"))).toEqual([]);
  });

  it("preserves explicitly recorded roles on decision stages", () => {
    const item = createRequestItemDetail();
    const common = { step: 1 as const, at: MOCK_NOW, actor: createSecondPersonSummary() };
    const timeline: TimelineStep[] = [
      { ...common, stage: "approved", role: "systemOwner" },
      { ...common, stage: "rejected", role: "owner" },
      { ...common, stage: "rejected", role: "admin" },
      { ...common, stage: "approved" },
    ];
    expect(requestItemDetailSchema.parse({ ...item, timeline }).timeline).toEqual(timeline);
  });

  it("responds 501 not_implemented on every contract route by default", async () => {
    const app = createApp();
    for (const route of Object.values(ROUTES)) {
      if (route.path === "/healthz" || route.path === "/readyz") continue;

      const method = route.method === "*" ? "GET" : route.method;
      const url = `http://localhost${materializePath(route.path)}${defaultQueryFor(route.path)}`;
      const body = defaultBodyFor(route.method, route.path);

      const res = await app.handle(
        new Request(url, {
          method,
          ...(body !== undefined
            ? {
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
              }
            : {}),
        }),
      );

      expect(res.status).toBe(501);
      const parsed = errorEnvelopeSchema.parse(await res.json());
      expect(parsed).toEqual(NOT_IMPLEMENTED_ENVELOPE);
    }
  });

  it("allows replacing individual stubs with typed handlers", async () => {
    const app = createApp({
      "me.get": () => ({
        email: "sam.reed@example.com",
        person: {
          id: 7,
          login: "sam.reed",
          fullName: "Sam Reed",
          kind: "employee",
          status: "active",
        },
        role: "admin",
        locale: "en",
        theme: "system",
        owns: [1, 2],
        adminCount: 2,
      }),
    });

    const client = treaty<App>(app);
    const meRes = await client.api.me.get();
    expect(meRes.status).toBe(200);
    expect(meRes.data?.person.login).toBe("sam.reed");
    expect(meRes.data?.role).toBe("admin");

    const catalogRes = await client.api.catalog.get();
    expect(catalogRes.status).toBe(501);
    expect(catalogRes.error?.value).toEqual(NOT_IMPLEMENTED_ENVELOPE);
  });

  it("compiles Eden treaty calls across parameterized, query, and body routes without any", async () => {
    const app = createApp();
    const client = treaty<App>(app);

    const catalogRes = await client.api.catalog.get({
      query: { q: "git", system: "gitlab", for: 3 },
    });
    expect(catalogRes.status).toBe(501);

    const reqRes = await client.api.requests.post({
      justification: "Project work",
      items: [{ entitlementId: 10, perpetual: true }],
    });
    expect(reqRes.status).toBe(501);

    const entPatchRes = await client.api.admin.entitlements({ id: 4 }).patch({
      revision: 2,
      reconcileMode: "observe",
    });
    expect(entPatchRes.status).toBe(501);

    const userBanRes = await client.api.admin.users({ id: "u-1" }).ban.post({
      reason: "Offboarded",
    });
    expect(userBanRes.status).toBe(501);

    const settingsRes = await client.api.settings.effective.get();
    expect(settingsRes.status).toBe(501);
  });
});
