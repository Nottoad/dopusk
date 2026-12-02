import type { MeResponse, OffboardingProgress, PersonCard } from "@dopusk/contract";

export const REACTIVATE_CLI_COMMAND = "dopusk admin reactivate";

export interface OffboardingSummary {
  totalSteps: number;
  doneSteps: number;
  failedAccountsCount: number;
  failedGrantsCount: number;
  failedCount: number;
  inProgressCount: number;
  isInProgress: boolean;
  isCompleted: boolean;
}

export function summarizeOffboarding(offboarding: OffboardingProgress): OffboardingSummary {
  const doneAccounts = offboarding.accounts.filter((a) => a.status === "done").length;
  const doneGrants = offboarding.grants.filter((g) => g.status === "revoked").length;
  const failedAccountsCount = offboarding.accounts.filter((a) => a.status === "failed").length;
  const failedGrantsCount = offboarding.grants.filter((g) => g.status === "failed").length;
  const queuedAccounts = offboarding.accounts.filter((a) => a.status === "queued").length;
  const activeGrants = offboarding.grants.filter(
    (g) => g.status === "revoking" || g.status === "pending" || g.status === "active",
  ).length;

  const totalSteps = offboarding.accounts.length + offboarding.grants.length;
  const doneSteps = doneAccounts + doneGrants;
  const failedCount = failedAccountsCount + failedGrantsCount;
  const inProgressCount = queuedAccounts + activeGrants;
  const isInProgress =
    inProgressCount > 0 || offboarding.status === "in_progress" || offboarding.status === "pending";
  const isCompleted = !isInProgress && failedCount === 0 && offboarding.status === "completed";

  return {
    totalSteps,
    doneSteps,
    failedAccountsCount,
    failedGrantsCount,
    failedCount,
    inProgressCount,
    isInProgress,
    isCompleted,
  };
}

export function hasInFlightPersonOperations(card: PersonCard | undefined): boolean {
  if (!card) return false;
  if (card.grants.some((grant) => grant.status === "pending" || grant.status === "revoking")) {
    return true;
  }
  if (card.offboarding) {
    return summarizeOffboarding(card.offboarding).isInProgress;
  }
  return false;
}

export function isLastAdminTarget(card: PersonCard, me: MeResponse | undefined): boolean {
  return (
    card.authUser?.role === "admin" &&
    !card.authUser.banned &&
    me?.adminCount !== undefined &&
    me.adminCount <= 1
  );
}

export interface OffboardingConsequences {
  hasAuthUser: boolean;
  activeAccountsCount: number;
  accountSystemsText: string;
  activeGrantsCount: number;
  grantSystemsText: string;
}

export function computeOffboardingConsequences(card: PersonCard): OffboardingConsequences {
  const activeAccounts = (card.accounts ?? []).filter((a) => !a.disabledAt);
  const activeGrants = card.grants.filter((g) => g.status !== "revoked");

  const accountSystems = Array.from(new Set(activeAccounts.map((a) => a.system.name)));
  const grantSystems = Array.from(new Set(activeGrants.map((g) => g.entitlement.system.name)));

  return {
    hasAuthUser: Boolean(card.authUser),
    activeAccountsCount: activeAccounts.length,
    accountSystemsText: accountSystems.join(", "),
    activeGrantsCount: activeGrants.length,
    grantSystemsText: grantSystems.join(", "),
  };
}
