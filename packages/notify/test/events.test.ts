import { describe, expect, it } from "bun:test";
import { parseNotificationPayload } from "../src/index";

describe("access event payloads", () => {
  it("require the grant id on grant.active", () => {
    const payload = { resource: "Grafana Editor", recipientName: "Friend", expiresAt: null };

    expect(() => parseNotificationPayload("grant.active", payload)).toThrow();
    expect(parseNotificationPayload("grant.active", { ...payload, grantId: "7" })).toMatchObject({
      grantId: "7",
    });
  });

  it("require the grant id on grant.revoked", () => {
    const payload = {
      resource: "Grafana Editor",
      holderName: "Friend",
      revokedAt: "2026-11-27T12:40:05.000Z",
      reasonCode: "manual",
    };

    expect(() => parseNotificationPayload("grant.revoked", payload)).toThrow();
    expect(parseNotificationPayload("grant.revoked", { ...payload, grantId: "7" })).toMatchObject({
      grantId: "7",
    });
  });
});
