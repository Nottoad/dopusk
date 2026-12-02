import type { ReconcileMode, ReconcileOverride } from "@dopusk/config";

export type ReconcileModeLimitReason = "entitlement_mode" | "system_ceiling" | "global_ceiling";

export interface ResolveEffectiveReconcileModeInput {
  readonly entitlementMode: string;
  readonly systemCeiling?: ReconcileMode;
  readonly globalCeiling?: ReconcileOverride;
}

export type EffectiveReconcileMode =
  | { readonly mode: "enforce"; readonly reason: null }
  | { readonly mode: "observe" | "off"; readonly reason: ReconcileModeLimitReason };

const MODE_RANK: Record<ReconcileMode, number> = {
  off: 0,
  observe: 1,
  enforce: 2,
};

export function normalizeReconcileMode(value: string): ReconcileMode {
  return value === "enforce" ? "enforce" : value === "off" ? "off" : "observe";
}

export function resolveEffectiveReconcileMode(
  input: ResolveEffectiveReconcileModeInput,
): EffectiveReconcileMode {
  const entitlementMode = normalizeReconcileMode(input.entitlementMode);
  const systemCeiling = input.systemCeiling ?? "observe";

  const sources: readonly [
    { mode: ReconcileMode; reason: ReconcileModeLimitReason },
    ...Array<{ mode: ReconcileMode; reason: ReconcileModeLimitReason }>,
  ] =
    input.globalCeiling !== undefined
      ? [
          { mode: input.globalCeiling, reason: "global_ceiling" },
          { mode: systemCeiling, reason: "system_ceiling" },
          { mode: entitlementMode, reason: "entitlement_mode" },
        ]
      : [
          { mode: systemCeiling, reason: "system_ceiling" },
          { mode: entitlementMode, reason: "entitlement_mode" },
        ];

  let lowest = sources[0];
  for (let i = 1; i < sources.length; i += 1) {
    const candidate = sources[i];
    if (candidate && MODE_RANK[candidate.mode] < MODE_RANK[lowest.mode]) {
      lowest = candidate;
    }
  }

  if (lowest.mode === "enforce") {
    return { mode: "enforce", reason: null };
  }
  return { mode: lowest.mode, reason: lowest.reason };
}
