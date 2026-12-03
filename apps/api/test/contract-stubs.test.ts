import { describe, expect, it } from "bun:test";
import { type AppConfig, loadConfig } from "@dopusk/config";
import {
  authProviderResponseSchema,
  errorEnvelopeSchema,
  NOT_IMPLEMENTED_ENVELOPE,
  ROUTES,
} from "@dopusk/contract";
import type { Actor } from "@dopusk/core";
import { createKysely, createServicePool, type DopuskDatabase } from "@dopusk/db";
import { createApp } from "../src/index";
import { createIdleBoss } from "./boss";
import { blockOutboundNetwork } from "./offline";

blockOutboundNetwork();

const TEST_USER_ACTOR: Actor = {
  kind: "user",
  userId: "user-1",
  personId: 1,
  login: "contract-user",
  role: "user",
  locale: "ru",
};

const TEST_ADMIN_ACTOR: Actor = { ...TEST_USER_ACTOR, role: "admin" };

const TEST_ENV: Record<string, string> = {
  DOPUSK_ENV: "test",
  DOPUSK_APP_BASE_URL: "https://dopusk.example.com",
  DOPUSK_AUTH_ISSUER: "https://idp.example.com/realms/main",
  DOPUSK_AUTH_CLIENT_ID: "dopusk-web",
  DOPUSK_AUTH_IDENTITY_SYSTEM: "keycloak",
  DOPUSK_DATABASE_URL: "postgres://user:pass@127.0.0.1:5432/dopusk",
  DOPUSK_AUTH_SECRET: "test-session-secret-value",
  DOPUSK_OIDC_CLIENT_SECRET: "test-oidc-secret-value",
};

function makeTestConfig(): AppConfig {
  return loadConfig(TEST_ENV, { profile: "api" });
}

function createFakeDb(): DopuskDatabase {
  const pool = createServicePool({
    connectionString: "postgres://user:pass@127.0.0.1:1/dopusk",
    connectionTimeoutMillis: 200,
  });
  pool.on("error", () => {});
  return createKysely(pool);
}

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
      return { locale: "ru" };
    case "/api/admin/entitlements":
      return {
        system: "keycloak",
        code: "ops-group",
        name: "Ops Group",
        externalRef: { object: "/ops" },
        approvalClass: "privileged",
        termPolicy: "class",
        isRequestable: true,
        reconcileMode: "observe",
      };
    case "/api/admin/entitlements/:id":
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
      return { decision: "rejected", comment: "Not needed" };
    case "/api/grants/:id/extend":
      return { requestedUntil: "2027-02-01T00:00:00Z" };
    case "/api/admin/people/:id":
      return { team: "Platform" };
    case "/api/onboarding":
      return {
        login: "jordan.lee",
        fullName: "Jordan Lee",
        email: "jordan.lee@example.com",
        kind: "employee",
        justification: "Onboarding",
        items: [{ entitlementId: 1, perpetual: true }],
      };
    case "/api/people/:id/offboard":
      return { justification: "Contract ended" };
    case "/api/admin/users/:id/ban":
      return { reason: "Suspended" };
    case "/api/admin/users/:id/unban":
      return {};
    case "/api/admin/catalog/import/apply":
      return { system: "keycloak", paths: ["/ops"] };
    case "/api/admin/catalog/import/members/apply":
      return { entitlementIds: [1] };
    case "/api/external-accounts/:id/link":
      return { personId: 1 };
    case "/api/admin/settings":
      return { settings: { autoCancelDays: 7 }, revision: 1 };
    default:
      return undefined;
  }
}

describe("API contract stubs and validation", () => {
  it("serves public routes and requires a session for every other API route", async () => {
    const db = createFakeDb();
    const config = makeTestConfig();
    const app = createApp({
      boss: createIdleBoss(),
      config,
      db,
      checkReady: async () => false,
    });

    try {
      const healthRes = await app.handle(new Request("http://localhost/healthz"));
      expect(healthRes.status).toBe(200);

      const readyRes = await app.handle(new Request("http://localhost/readyz"));
      expect(readyRes.status).toBe(503);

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

        if (route.access === "public") {
          switch (route.path) {
            case "/api/auth/*":
              expect(res.status).toBe(501);
              break;
            case "/api/auth/provider":
              expect(res.status).toBe(200);
              expect(authProviderResponseSchema.parse(await res.json())).toEqual({
                providerId: config.auth.providerId,
              });
              break;
            default:
              throw new Error(`Unexpected public API route: ${method} ${url}`);
          }
          continue;
        }
        expect(res.status).toBe(401);
        expect(errorEnvelopeSchema.parse(await res.json()).code).toBe("unauthenticated");
      }
    } finally {
      await db.destroy();
    }
  });

  it("requires a session before parsing or validating input for every non-public API route", async () => {
    const db = createFakeDb();
    const app = createApp({
      boss: createIdleBoss(),
      config: makeTestConfig(),
      db,
      checkReady: async () => false,
    });

    try {
      for (const route of Object.values(ROUTES)) {
        if (route.access === "public") {
          continue;
        }

        const method = route.method;
        const url = `http://localhost${materializePath(route.path)}?limit=abc&page=-5&status=zzz&from=notadate&draft=maybe`;
        const hasBody = method === "POST" || method === "PUT" || method === "PATCH";

        const res = await app.handle(
          new Request(url, {
            method,
            ...(hasBody
              ? {
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ bogus: 1, locale: "de" }),
                }
              : {}),
          }),
        );

        expect(res.status).toBe(401);
        expect(errorEnvelopeSchema.parse(await res.json()).code).toBe("unauthenticated");
      }

      const malformedRes = await app.handle(
        new Request("http://localhost/api/me", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: "{not-json",
        }),
      );
      expect(malformedRes.status).toBe(401);
      expect(errorEnvelopeSchema.parse(await malformedRes.json()).code).toBe("unauthenticated");
    } finally {
      await db.destroy();
    }
  });

  it("serves 501 not_implemented in the closed error envelope when sign-in is not configured", async () => {
    const db = createFakeDb();
    const app = createApp({
      boss: createIdleBoss(),
      config: makeTestConfig(),
      db,
      resolveActor: async () => TEST_USER_ACTOR,
    });

    try {
      const res = await app.handle(new Request("http://localhost/api/auth/session"));
      expect(res.status).toBe(501);
      expect(errorEnvelopeSchema.parse(await res.json())).toEqual(NOT_IMPLEMENTED_ENVELOPE);
    } finally {
      await db.destroy();
    }
  });

  it("validates request body, query, and params against contract DTOs with 422 envelope", async () => {
    const db = createFakeDb();
    const app = createApp({
      boss: createIdleBoss(),
      config: makeTestConfig(),
      db,
      resolveActor: async () => TEST_ADMIN_ACTOR,
    });

    try {
      const badLocale = await app.handle(
        new Request("http://localhost/api/me", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ locale: "de" }),
        }),
      );
      expect(badLocale.status).toBe(422);
      expect(errorEnvelopeSchema.parse(await badLocale.json()).code).toBe("validation");

      const badRequestItems = await app.handle(
        new Request("http://localhost/api/requests", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ items: [] }),
        }),
      );
      expect(badRequestItems.status).toBe(422);
      expect(errorEnvelopeSchema.parse(await badRequestItems.json()).code).toBe("validation");

      const badParamId = await app.handle(new Request("http://localhost/api/catalog/not-a-number"));
      expect(badParamId.status).toBe(422);
      expect(errorEnvelopeSchema.parse(await badParamId.json()).code).toBe("validation");

      const badQueryBool = await app.handle(
        new Request("http://localhost/api/admin/catalog?draft=maybe"),
      );
      expect(badQueryBool.status).toBe(422);
      expect(errorEnvelopeSchema.parse(await badQueryBool.json()).code).toBe("validation");

      const badOnboardingEmail = await app.handle(
        new Request("http://localhost/api/onboarding", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            login: "jordan.lee",
            fullName: "Jordan Lee",
            email: "not-an-email",
            kind: "employee",
            justification: "New hire",
            items: [{ entitlementId: 1 }],
          }),
        }),
      );
      expect(badOnboardingEmail.status).toBe(422);
      expect(errorEnvelopeSchema.parse(await badOnboardingEmail.json()).code).toBe("validation");

      const missingPreviewSystem = await app.handle(
        new Request("http://localhost/api/admin/catalog/import/preview"),
      );
      expect(missingPreviewSystem.status).toBe(422);
      expect(errorEnvelopeSchema.parse(await missingPreviewSystem.json()).code).toBe("validation");
    } finally {
      await db.destroy();
    }
  });
});
