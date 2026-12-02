import { expect, it } from "bun:test";
import { createOnboarding } from "../../src/onboarding/service";

it("rejects a long malformed onboarding email within one second", async () => {
  const start = performance.now();
  await expect(
    createOnboarding(
      null as never,
      { kind: "user", userId: "1", personId: 1, login: "admin", role: "admin" },
      {
        login: "person",
        fullName: "Example Person",
        email: `!@${"!.".repeat(60_000)}@`,
        kind: "employee",
        justification: "test",
        items: [{ entitlementId: 1 }],
      },
      null as never,
    ),
  ).rejects.toThrow("Onboarding validation failed");
  expect(performance.now() - start).toBeLessThan(1000);
});
