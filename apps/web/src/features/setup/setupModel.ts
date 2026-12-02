import type { SetupStateResponse } from "@dopusk/contract";

export const SETUP_STEPS = ["sign-in", "systems", "import", "people", "summary"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export type SummaryStepId = "sign-in" | "systems" | "import" | "people";

// Steps whose state is computed on the server from live data; sign-in and language have none.
export type SetupCheckedStep = "systems" | "import" | "people";
export type SetupStepStatus = "done" | "open";

// Mirrors the server rule in packages/core/src/setup/service.ts.
const MIN_ADMINS = 2;

export function getCheckedStepStatuses(
  state: SetupStateResponse,
): Record<SetupCheckedStep, SetupStepStatus> {
  const systemsReady = state.systems.total > 0 && state.systems.ready === state.systems.total;
  const importDone = state.catalog.entitlements > 0;
  const peopleDone = state.admins >= MIN_ADMINS && state.catalog.withoutOwners === 0;
  return {
    systems: systemsReady ? "done" : "open",
    import: importDone ? "done" : "open",
    people: peopleDone ? "done" : "open",
  };
}

export const SETUP_DEFERRED_STORAGE_KEY = "dopusk.setup.deferred";

export function isSetupDeferred(): boolean {
  try {
    return window.sessionStorage.getItem(SETUP_DEFERRED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markSetupDeferred(): void {
  try {
    window.sessionStorage.setItem(SETUP_DEFERRED_STORAGE_KEY, "1");
  } catch {
    // Storage can be unavailable; the wizard then opens again on the next visit to "/".
  }
}

export interface AutoOpenInput {
  isAdmin: boolean;
  // undefined until the setup state has loaded.
  completed: boolean | undefined;
  deferred: boolean;
  hasSearch: boolean;
}

// Only a bare "/" opens the wizard; deep links such as "/?extend=7" never do.
export function shouldAutoOpenSetup({ isAdmin, completed, deferred, hasSearch }: AutoOpenInput) {
  return isAdmin && completed === false && !deferred && !hasSearch;
}
