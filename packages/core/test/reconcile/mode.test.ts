import { describe, expect, it } from "bun:test";
import type { ReconcileMode, ReconcileOverride } from "@dopusk/config";
import { type EffectiveReconcileMode, resolveEffectiveReconcileMode } from "../../src/reconcile";

describe("resolveEffectiveReconcileMode", () => {
  const cases: ReadonlyArray<{
    readonly name: string;
    readonly entitlementMode: string;
    readonly systemCeiling?: ReconcileMode;
    readonly globalCeiling?: ReconcileOverride;
    readonly expected: EffectiveReconcileMode;
  }> = [
    {
      name: "all enforce with no global override",
      entitlementMode: "enforce",
      systemCeiling: "enforce",
      globalCeiling: undefined,
      expected: { mode: "enforce", reason: null },
    },
    {
      name: "global ceiling observe caps enforce system and entitlement",
      entitlementMode: "enforce",
      systemCeiling: "enforce",
      globalCeiling: "observe",
      expected: { mode: "observe", reason: "global_ceiling" },
    },
    {
      name: "global ceiling off caps enforce system and entitlement",
      entitlementMode: "enforce",
      systemCeiling: "enforce",
      globalCeiling: "off",
      expected: { mode: "off", reason: "global_ceiling" },
    },
    {
      name: "system ceiling observe caps enforce entitlement",
      entitlementMode: "enforce",
      systemCeiling: "observe",
      globalCeiling: undefined,
      expected: { mode: "observe", reason: "system_ceiling" },
    },
    {
      name: "system ceiling off caps enforce entitlement",
      entitlementMode: "enforce",
      systemCeiling: "off",
      globalCeiling: undefined,
      expected: { mode: "off", reason: "system_ceiling" },
    },
    {
      name: "entitlement mode observe caps enforce ceilings",
      entitlementMode: "observe",
      systemCeiling: "enforce",
      globalCeiling: undefined,
      expected: { mode: "observe", reason: "entitlement_mode" },
    },
    {
      name: "entitlement mode off caps enforce ceilings",
      entitlementMode: "off",
      systemCeiling: "enforce",
      globalCeiling: undefined,
      expected: { mode: "off", reason: "entitlement_mode" },
    },
    {
      name: "stricter system off wins over global observe",
      entitlementMode: "enforce",
      systemCeiling: "off",
      globalCeiling: "observe",
      expected: { mode: "off", reason: "system_ceiling" },
    },
    {
      name: "stricter entitlement off wins over global observe",
      entitlementMode: "off",
      systemCeiling: "enforce",
      globalCeiling: "observe",
      expected: { mode: "off", reason: "entitlement_mode" },
    },
    {
      name: "stricter global off wins over system observe",
      entitlementMode: "enforce",
      systemCeiling: "observe",
      globalCeiling: "off",
      expected: { mode: "off", reason: "global_ceiling" },
    },
    {
      name: "tie at observe prefers global ceiling then system ceiling",
      entitlementMode: "observe",
      systemCeiling: "observe",
      globalCeiling: "observe",
      expected: { mode: "observe", reason: "global_ceiling" },
    },
    {
      name: "tie at observe without global ceiling prefers system ceiling",
      entitlementMode: "observe",
      systemCeiling: "observe",
      globalCeiling: undefined,
      expected: { mode: "observe", reason: "system_ceiling" },
    },
    {
      name: "unknown entitlement mode safely defaults to observe",
      entitlementMode: "unexpected",
      systemCeiling: "enforce",
      globalCeiling: undefined,
      expected: { mode: "observe", reason: "entitlement_mode" },
    },
    {
      name: "missing system ceiling safely defaults to observe",
      entitlementMode: "enforce",
      systemCeiling: undefined,
      globalCeiling: undefined,
      expected: { mode: "observe", reason: "system_ceiling" },
    },
  ];

  for (const entry of cases) {
    it(entry.name, () => {
      expect(
        resolveEffectiveReconcileMode({
          entitlementMode: entry.entitlementMode,
          systemCeiling: entry.systemCeiling,
          globalCeiling: entry.globalCeiling,
        }),
      ).toEqual(entry.expected);
    });
  }
});
