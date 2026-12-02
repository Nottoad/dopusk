import { describe, expect, it } from "bun:test";
import {
  AUDIT_ACTION,
  AUDIT_ACTIONS,
  AUDIT_OBJECT_TYPE,
  AUDIT_OBJECT_TYPES,
  auditActionSchema,
  auditEventSchema,
  auditListQuerySchema,
  auditObjectTypeSchema,
} from "../src/index";

describe("audit contract vocabulary", () => {
  it("keeps AUDIT_ACTIONS and AUDIT_OBJECT_TYPES in sync with AUDIT_ACTION and AUDIT_OBJECT_TYPE", () => {
    expect([...AUDIT_ACTIONS]).toEqual(Object.values(AUDIT_ACTION));
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length);

    expect([...AUDIT_OBJECT_TYPES]).toEqual(Object.values(AUDIT_OBJECT_TYPE));
    expect(new Set(AUDIT_OBJECT_TYPES).size).toBe(AUDIT_OBJECT_TYPES.length);
  });

  it("excludes retired/unused drift.detected action and five unused object types", () => {
    expect(auditActionSchema.safeParse("drift.detected").success).toBe(false);
    expect(auditActionSchema.safeParse("user.role_granted").success).toBe(false);

    for (const removedObjectType of [
      "auth_session",
      "approval",
      "reconcile_run",
      "outbox_task",
      "notification",
      "system",
      "user",
    ]) {
      expect(auditObjectTypeSchema.safeParse(removedObjectType).success).toBe(false);
    }
  });

  it("validates action and objectType in auditEventSchema and auditListQuerySchema", () => {
    expect(
      auditEventSchema.safeParse({
        id: 1,
        occurredAt: "2026-11-29T10:00:00Z",
        actorKind: "user",
        actorLogin: "admin",
        action: AUDIT_ACTION.ROLE_GRANTED,
        objectType: AUDIT_OBJECT_TYPE.AUTH_USER,
        details: {},
      }).success,
    ).toBe(true);

    expect(
      auditEventSchema.safeParse({
        id: 1,
        occurredAt: "2026-11-29T10:00:00Z",
        actorKind: "user",
        actorLogin: "admin",
        action: "user.role_granted",
        objectType: "user",
        details: {},
      }).success,
    ).toBe(false);

    expect(
      auditListQuerySchema.safeParse({
        action: AUDIT_ACTION.SETTINGS_CHANGED,
        objectType: AUDIT_OBJECT_TYPE.TARGET_SYSTEM,
      }).success,
    ).toBe(true);

    expect(
      auditListQuerySchema.safeParse({
        action: "settings.updated",
      }).success,
    ).toBe(false);
  });
});
