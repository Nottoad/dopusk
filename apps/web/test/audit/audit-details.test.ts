import { createAuditEvent } from "@dopusk/contract/testing";
import { translate } from "@dopusk/i18n";
import { describe, expect, it } from "vitest";
import {
  formatAuditFields,
  formatAuditRowBriefDetails,
  resolveAuditObjectDisplay,
} from "../../src/features/audit/auditFormat";

describe("audit details", () => {
  it("describes changed settings as localized field differences", () => {
    const event = createAuditEvent({
      action: "settings.changed",
      objectType: "setting",
      details: {
        before: {
          justification: "always",
          leadsManagementEnabled: false,
          telemetry: { enabled: true },
          terms: { privileged: { maxDays: 90, reminderDays: [14, 7, 1], defaultDays: 30 } },
        },
        after: {
          justification: "privileged",
          leadsManagementEnabled: true,
          telemetry: { enabled: false },
          terms: { privileged: { maxDays: 14, reminderDays: [4, 1], defaultDays: 30 } },
        },
      },
    });
    const result = formatAuditRowBriefDetails(event, "ru", (key, params) =>
      translate("ru", key, params),
    );
    expect(result).toContain("90 → 14 дней");
    expect(result).toContain("14, 7, 1 → 4, 1 дней");
    expect(result).toContain("Всегда → Только для привилегированных");
    expect(result).toContain("Доступы под управлением руководителей: Нет → Да");
    expect(result).toContain("Статистика использования: Да → Нет");
    expect(result).not.toContain("defaultDays");
    expect(result).not.toContain("{");
  });

  it("uses the actor login for an administrator's sign-in object", () => {
    const event = createAuditEvent({
      action: "admin.sign_in",
      objectType: "auth_user",
      actorLogin: "admin@example.com",
      details: { userId: "opaque-id" },
    });
    expect(
      resolveAuditObjectDisplay(event, (key, params) => translate("en", key, params)).title,
    ).toBe("admin@example.com");
  });

  it("expands nested extra values and hides secret keys", () => {
    const lines = formatAuditFields(
      undefined,
      { nested: { note: "hello", password: "hidden" }, entries: [{ name: "first" }] },
      "en",
      (key, params) => translate("en", key, params),
      false,
    );
    expect(lines.join(" ")).toContain("nested.note: hello");
    expect(lines.join(" ")).toContain("entries.1.name: first");
    expect(lines.join(" ")).not.toContain("hidden");
    expect(lines.join(" ")).not.toContain("{");
  });
});
