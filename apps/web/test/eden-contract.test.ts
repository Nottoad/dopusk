import type { App } from "@dopusk/contract";
import { treaty } from "@elysiajs/eden";
import { describe, expect, it } from "vitest";

describe("Eden client against @dopusk/contract App", () => {
  it("compiles typed Eden calls from apps/web without any", () => {
    const client = treaty<App>("http://localhost:3000");

    const callCatalog = () =>
      client.api.catalog.get({
        query: { q: "dev", system: "keycloak", for: 1 },
      });
    const callMe = () => client.api.me.get();
    const callUpdateMe = () => client.api.me.patch({ locale: "en" });
    const callCreateRequest = () =>
      client.api.requests.post({
        justification: "Team access",
        items: [{ entitlementId: 1, perpetual: true }],
      });
    const callDecision = () =>
      client.api["request-items"]({ id: 1 }).decision.post({
        decision: "approved",
      });
    const callSettings = () => client.api.admin.settings.get();

    expect(typeof callCatalog).toBe("function");
    expect(typeof callMe).toBe("function");
    expect(typeof callUpdateMe).toBe("function");
    expect(typeof callCreateRequest).toBe("function");
    expect(typeof callDecision).toBe("function");
    expect(typeof callSettings).toBe("function");
  });
});
