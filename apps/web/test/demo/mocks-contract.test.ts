import {
  adminCatalogListResponseSchema,
  adminEntitlementDetailSchema,
  adminSettingsResponseSchema,
  adminSystemsListResponseSchema,
  adminUsersListResponseSchema,
  approvalsDecidedResponseSchema,
  approvalsListResponseSchema,
  auditListResponseSchema,
  catalogDetailSchema,
  catalogListResponseSchema,
  driftListResponseSchema,
  effectiveSettingsResponseSchema,
  entitlementHoldersResponseSchema,
  errorEnvelopeSchema,
  grantsMineResponseSchema,
  importGroupsPreviewResponseSchema,
  importMembersPreviewResponseSchema,
  meResponseSchema,
  metricsReportResponseSchema,
  mySessionsResponseSchema,
  onboardingCheckResponseSchema,
  peopleListResponseSchema,
  personCardSchema,
  ROUTES,
  type RouteKey,
  reconcileRunsResponseSchema,
  reconcileSummaryResponseSchema,
  requestDetailSchema,
  requestsListResponseSchema,
  setupStateResponseSchema,
  systemObjectsResponseSchema,
  systemsListResponseSchema,
  taskResponseSchema,
  userSessionsResponseSchema,
} from "@dopusk/contract";
import { getResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import type { z } from "zod";
import { chooseDemoPersona, DEMO_PERSONAS, type DemoPersona } from "../../src/features/demo/demo";
import { browserMockHandlers } from "../../src/mocks/registry";

type GetRouteKey = {
  [K in RouteKey]: (typeof ROUTES)[K]["method"] extends "GET" ? K : never;
}[RouteKey];

// null: probes and the system icon answer with no JSON DTO.
const GET_SCHEMAS: Record<GetRouteKey, z.ZodType | null> = {
  "probes.healthz": null,
  "probes.readyz": null,
  "me.get": meResponseSchema,
  "me.sessions": mySessionsResponseSchema,
  "tasks.get": taskResponseSchema,
  "catalog.list": catalogListResponseSchema,
  "catalog.get": catalogDetailSchema,
  "entitlements.holders": entitlementHoldersResponseSchema,
  "adminCatalog.list": adminCatalogListResponseSchema,
  "adminEntitlements.get": adminEntitlementDetailSchema,
  "systems.list": systemsListResponseSchema,
  "systems.icon": null,
  "requests.list": requestsListResponseSchema,
  "requests.get": requestDetailSchema,
  "approvals.list": approvalsListResponseSchema,
  "approvals.decided": approvalsDecidedResponseSchema,
  "grants.mine": grantsMineResponseSchema,
  "people.list": peopleListResponseSchema,
  "people.get": personCardSchema,
  "onboarding.check": onboardingCheckResponseSchema,
  "adminUsers.list": adminUsersListResponseSchema,
  "adminUsers.sessions": userSessionsResponseSchema,
  "adminSystems.list": adminSystemsListResponseSchema,
  "adminSystems.objects": systemObjectsResponseSchema,
  "import.groupsPreview": importGroupsPreviewResponseSchema,
  "import.membersPreview": importMembersPreviewResponseSchema,
  "drift.list": driftListResponseSchema,
  "reconcile.runs": reconcileRunsResponseSchema,
  "reconcile.summary": reconcileSummaryResponseSchema,
  "settings.effective": effectiveSettingsResponseSchema,
  "adminSettings.get": adminSettingsResponseSchema,
  "setup.get": setupStateResponseSchema,
  "audit.list": auditListResponseSchema,
  "metrics.report": metricsReportResponseSchema,
};

const TASK_ID = 901;

async function call(path: string): Promise<{ status: number; body: unknown }> {
  const response = await getResponse(browserMockHandlers, new Request(`http://localhost${path}`));
  if (!response) throw new Error(`No browser mock answers GET ${path}`);
  return { status: response.status, body: await response.json() };
}

async function first<T>(path: string, schema: z.ZodType<{ items: T[] }>): Promise<T> {
  const item = schema.parse((await call(path)).body).items[0];
  if (item === undefined) throw new Error(`GET ${path} returned no items`);
  return item;
}

/** Real ids from the list routes, so the detail routes answer with data rather than 404. */
async function routePaths(): Promise<Record<GetRouteKey, string>> {
  const catalogId = (await first("/api/catalog", catalogListResponseSchema)).id;
  const entitlementId = (await first("/api/admin/catalog", adminCatalogListResponseSchema)).id;
  const requestId = (await first("/api/requests", requestsListResponseSchema)).id;
  const personId = (await first("/api/people", peopleListResponseSchema)).id;
  const userId = (await first("/api/admin/users", adminUsersListResponseSchema)).id;
  const systemCode = (await first("/api/admin/systems", adminSystemsListResponseSchema)).code;

  const params: Partial<Record<GetRouteKey, string | number>> = {
    "tasks.get": TASK_ID,
    "catalog.get": catalogId,
    "entitlements.holders": catalogId,
    "adminEntitlements.get": entitlementId,
    "systems.icon": systemCode,
    "requests.get": requestId,
    "people.get": personId,
    "adminUsers.sessions": userId,
    "adminSystems.objects": systemCode,
  };
  const queries: Partial<Record<GetRouteKey, string>> = {
    "onboarding.check": "?login=new.person&email=new.person%40example.com",
    "import.groupsPreview": `?system=${systemCode}`,
    "import.membersPreview": `?entitlement=${entitlementId}`,
  };

  const paths = {} as Record<GetRouteKey, string>;
  for (const key of Object.keys(GET_SCHEMAS) as GetRouteKey[]) {
    const param = params[key];
    const path =
      param === undefined ? ROUTES[key].path : ROUTES[key].path.replace(/:\w+/, String(param));
    paths[key] = `${path}${queries[key] ?? ""}`;
  }
  return paths;
}

async function contractViolations(persona: DemoPersona): Promise<string[]> {
  chooseDemoPersona(persona, "en");
  const paths = await routePaths();
  const violations: string[] = [];
  for (const [key, schema] of Object.entries(GET_SCHEMAS) as [GetRouteKey, z.ZodType | null][]) {
    if (!schema) continue;
    const { status, body } = await call(paths[key]);
    if (status === 200) {
      const parsed = schema.safeParse(body);
      if (!parsed.success) violations.push(`${key} ${paths[key]}: ${parsed.error.message}`);
    } else if (persona === "admin" || !errorEnvelopeSchema.safeParse(body).success) {
      violations.push(`${key} ${paths[key]}: status ${status}`);
    }
  }
  return violations;
}

afterEach(() => {
  window.sessionStorage.clear();
});

describe("browser mocks shipped in the demo", () => {
  it.each(DEMO_PERSONAS)(
    "answer every GET route with contract data for the %s",
    async (persona) => {
      expect(await contractViolations(persona)).toEqual([]);
    },
  );
});
