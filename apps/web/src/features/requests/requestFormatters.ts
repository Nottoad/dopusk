import type {
  CancelReason,
  ConnectorErrorReason,
  CurrentApprovers,
  PersonSummary,
  RequestDetail,
  RequestItemDetail,
  RequestKind,
  RequestStatus,
  TimelineStep,
} from "@dopusk/contract";
import {
  formatDateTime,
  formatUnitDays,
  formatUtcDate,
  getReasonText,
  type Locale,
  selectPlural,
  type TranslationKey,
  type TranslationParams,
} from "@dopusk/i18n";
import type { ActivityLogEntry, AvatarKind, StatusShape, StatusTone } from "@dopusk/ui";
import { accessLevelLabel } from "../request-form/accessLevel";

export type TranslatorFn = (key: TranslationKey, params?: TranslationParams) => string;

export function formatRequestItemLevel(
  item: Pick<RequestItemDetail, "kind" | "level" | "currentLevel">,
  t: TranslatorFn,
): string | undefined {
  if (item.level === undefined) return undefined;
  const level = accessLevelLabel(item.level, t);
  if (item.kind === "level" && item.currentLevel !== undefined) {
    return t("requests.levelChangeValue", {
      previous: accessLevelLabel(item.currentLevel, t),
      level,
    });
  }
  return t("common.accessLevelValue", { level });
}

export function formatRequestNumber(id: number): string {
  return String(id).padStart(4, "0");
}

export function formatRequestNumberPrefix(locale: Locale): string {
  return locale === "ru" ? "№\u00a0" : "#";
}

export function getAvatarKind(person: PersonSummary): AvatarKind {
  if (person.kind === "service") return "service";
  if (person.kind === "guest") return "external";
  return "person";
}

export function getRequestTypeLabel(
  kind: RequestKind,
  hasExtensions: boolean,
  t: TranslatorFn,
): string {
  if (kind === "onboarding") return t("requests.typeOnboarding");
  if (kind === "offboarding") return t("requests.typeOffboarding");
  if (hasExtensions) return t("requests.typeExtension");
  return t("requests.typeAccess");
}

export function getRequestStatusBadgeProps(
  status: RequestStatus,
  t: TranslatorFn,
): { label: string; tone: StatusTone; shape: StatusShape } {
  switch (status) {
    case "pending":
      return { label: t("status.pending"), tone: "default", shape: "clock" };
    case "in_progress":
      return { label: t("requests.statusInProgress"), tone: "now", shape: "progress" };
    case "completed":
      return { label: t("requests.statusCompleted"), tone: "default", shape: "check" };
    case "rejected":
      return { label: t("requests.statusRejected"), tone: "err", shape: "cross" };
    case "cancelled":
      return { label: t("requests.statusCancelled"), tone: "muted", shape: "cross" };
    case "failed":
      return { label: t("requests.statusFailed"), tone: "err", shape: "cross" };
  }
}

export function getItemStatusBadgeProps(
  item: RequestItemDetail,
  t: TranslatorFn,
): { label: string; tone: StatusTone; shape: StatusShape } {
  const isLevelChange = item.kind === "level";
  switch (item.status) {
    case "pending":
      if (item.canDecide) {
        return { label: t("status.awaitsYourDecision"), tone: "now", shape: "clock" };
      }
      return { label: t("status.pending"), tone: "default", shape: "clock" };
    case "approved":
      return {
        label: t(isLevelChange ? "requests.levelApplying" : "status.granting"),
        tone: "now",
        shape: "progress",
      };
    case "provisioned":
      return {
        label: t(isLevelChange ? "requests.levelApplied" : "status.granted"),
        tone: "default",
        shape: "check",
      };
    case "rejected":
      return { label: t("status.rejected"), tone: "err", shape: "cross" };
    case "cancelled":
      return { label: t("status.cancelled"), tone: "muted", shape: "circle" };
    case "failed":
      return {
        label: t(isLevelChange ? "requests.levelFailed" : "status.notGranted"),
        tone: "err",
        shape: "cross",
      };
  }
}

export function getCancelReasonText(reason: CancelReason | undefined, locale: Locale): string {
  const code = reason ?? "author_cancelled";
  return getReasonText(
    locale,
    "cancel",
    code,
    code === "auto_cancel_timeout" ? { days: formatUnitDays(14, locale) } : undefined,
  );
}

export function getFailedReasonFromItem(item: RequestItemDetail): ConnectorErrorReason {
  for (let i = item.timeline.length - 1; i >= 0; i -= 1) {
    const step = item.timeline[i];
    if (step?.stage === "failed") {
      return step.reason;
    }
  }
  return "unknown";
}

export function getConnectorReasonDetail(
  reason: ConnectorErrorReason,
  locale: Locale,
  isAdmin: boolean,
): { short: string; action?: string } {
  const short = getReasonText(locale, "connector", reason);
  if (!isAdmin || reason === "protected_account") {
    return { short };
  }
  const actionKey = `reason.connector.${reason}.action` as TranslationKey;
  const action = getReasonText(locale, "connector", `${reason}.action` as ConnectorErrorReason);
  return {
    short,
    action: action !== actionKey ? action : undefined,
  };
}

export type ApproverRole = NonNullable<
  Extract<TimelineStep, { stage: "approved" | "rejected" }>["role"]
>;
export type ProvisionOutcome = NonNullable<
  Extract<TimelineStep, { stage: "provisioned" }>["outcome"]
>;

export function formatApproverRole(role: ApproverRole, t: TranslatorFn): string {
  switch (role) {
    case "owner":
      return t("requests.approverRole.owner");
    case "systemOwner":
      return t("requests.approverRole.systemOwner");
    case "admin":
      return t("requests.approverRole.admin");
  }
}

export function formatGrantOutcome(outcome: ProvisionOutcome, t: TranslatorFn): string {
  return outcome === "already"
    ? t("requests.grantOutcome.already")
    : t("requests.grantOutcome.changed");
}

export function formatAttemptsCount(count: number, locale: Locale, t: TranslatorFn): string {
  const key = selectPlural(count, locale, {
    one: "requests.attemptsCountOne",
    few: "requests.attemptsCountFew",
    other: "requests.attemptsCountOther",
  }) as TranslationKey;
  return t(key, { count });
}

export function getApproversEscalation(
  approvers?: CurrentApprovers,
): CurrentApprovers["escalation"] {
  return approvers?.escalation ?? approvers?.escalationReason;
}

export function formatEscalationReason(
  reason: NonNullable<CurrentApprovers["escalation"]>,
  t: TranslatorFn,
): string {
  switch (reason) {
    case "no_other_owner":
      return t("reason.approval.no_other_owner");
  }
}

export function formatCurrentApprovers(item: RequestItemDetail, t: TranslatorFn): string {
  const approvers = item.currentApprovers;
  if (!approvers) return t("requests.nowDecideAdmins");
  if (approvers.noApprover) return t("requests.nowNoApprover");
  if (approvers.kind === "admins") return t("requests.nowDecideAdmins");
  const names = (approvers.people ?? []).map((p) => p.fullName).filter(Boolean);
  if (names.length === 0) return t("requests.nowDecideAdmins");
  if (approvers.kind === "owners_or_admins") {
    return t("requests.nowDecideOwnersOrAdmins", { owners: names.join(", ") });
  }
  return t("requests.nowDecideOwners", { owners: names.join(", ") });
}

export function formatItemsCountLabel(count: number, locale: Locale, t: TranslatorFn): string {
  const key = selectPlural(count, locale, {
    one: "requests.itemCountOne",
    few: "requests.itemCountFew",
    other: "requests.itemCountOther",
  }) as TranslationKey;
  return t(key, { count });
}

export function formatRequestDetailTitle(
  detail: RequestDetail,
  locale: Locale,
  t: TranslatorFn,
): string {
  if (detail.kind === "onboarding") {
    return t("requests.detailTitleOnboarding", { person: detail.beneficiary.fullName });
  }
  if (detail.kind === "offboarding") {
    return t("requests.detailTitleOffboarding", { person: detail.beneficiary.fullName });
  }
  const count = detail.items.length;
  const key = selectPlural(count, locale, {
    one: "requests.detailTitleAccessOne",
    few: "requests.detailTitleAccessFew",
    other: "requests.detailTitleAccessOther",
  }) as TranslationKey;
  return t(key, { count });
}

export function formatAllGrantedLabel(count: number, locale: Locale, t: TranslatorFn): string {
  const key = selectPlural(count, locale, {
    one: "requests.nowAllGrantedOne",
    few: "requests.nowAllGrantedFew",
    other: "requests.nowAllGrantedOther",
  }) as TranslationKey;
  return t(key, { count });
}

export function formatSummaryRequestsUnit(count: number, locale: Locale, t: TranslatorFn): string {
  const key = selectPlural(count, locale, {
    one: "requests.summaryRequestsOne",
    few: "requests.summaryRequestsFew",
    other: "requests.summaryRequestsOther",
  }) as TranslationKey;
  return t(key);
}

export function formatSummaryGrantedUnit(
  grantedCount: number,
  total: number,
  locale: Locale,
  t: TranslatorFn,
): string {
  const key = selectPlural(grantedCount, locale, {
    one: "requests.summaryGrantedUnitOne",
    few: "requests.summaryGrantedUnitFew",
    other: "requests.summaryGrantedUnitOther",
  }) as TranslationKey;
  return t(key, { total });
}

export function formatActivityShowMoreLabel(
  count: number,
  locale: Locale,
  t: TranslatorFn,
): string {
  const key = selectPlural(count, locale, {
    one: "requests.activityShowMoreOne",
    few: "requests.activityShowMoreFew",
    other: "requests.activityShowMoreOther",
  }) as TranslationKey;
  return t(key, { count });
}

interface RawActivityEvent {
  id: string;
  itemId?: number;
  at: string;
  marker: ActivityLogEntry["marker"];
  title: string;
  subtitle?: string;
}

export function buildRequestActivity(
  detail: RequestDetail,
  locale: Locale,
  t: TranslatorFn,
): ActivityLogEntry[] {
  const events: RawActivityEvent[] = [];

  events.push({
    id: `submitted-${detail.id}`,
    at: detail.createdAt,
    marker: "human",
    title:
      detail.items.length > 0
        ? `${t("requests.activitySent")} · ${formatItemsCountLabel(detail.items.length, locale, t)}`
        : t("requests.activitySent"),
    subtitle:
      detail.author.id === detail.beneficiary.id
        ? `${detail.author.fullName} · ${t("requests.forThemselves")}`
        : `${detail.author.fullName} → ${detail.beneficiary.fullName}`,
  });

  if (detail.accountStep?.createdAt) {
    events.push({
      id: "account-created",
      at: detail.accountStep.createdAt,
      marker: detail.accountStep.status === "failed" ? "error" : "system",
      title:
        detail.accountStep.status === "failed"
          ? t("requests.nowOnboardingAccountFailed")
          : t("onboarding.stepAccountCreated"),
      subtitle: t("requests.activityAutomatically"),
    });
    if (detail.accountStep.status === "created") {
      events.push({
        id: "account-email-sent",
        at: detail.accountStep.createdAt,
        marker: "system",
        title: t("onboarding.stepEmailSent"),
        subtitle: t("requests.activityAutomatically"),
      });
    }
  }

  for (const item of detail.items) {
    const itemName = item.entitlement.name;
    for (const [idx, step] of item.timeline.entries()) {
      if (step.stage === "submitted" || step.stage === "awaiting_approval") {
        continue;
      }
      if (step.stage === "approved") {
        const subParts = [
          step.actor.fullName,
          step.role ? formatApproverRole(step.role, t) : "",
          t("requests.nowStepOf", { step: step.step, total: item.stepsTotal }),
          step.escalation ? formatEscalationReason(step.escalation, t) : "",
          step.comment ? t("requests.quotedComment", { comment: step.comment }) : "",
        ].filter(Boolean);
        events.push({
          id: `item-${item.id}-approved-${step.step}-${idx}`,
          itemId: item.id,
          at: step.at,
          marker: "human",
          title: `${t("requests.activityApproved")} · ${itemName}`,
          subtitle: subParts.join(" · "),
        });
      } else if (step.stage === "rejected") {
        const subParts = [
          step.actor.fullName,
          step.role ? formatApproverRole(step.role, t) : "",
          t("requests.nowStepOf", { step: step.step, total: item.stepsTotal }),
          step.escalation ? formatEscalationReason(step.escalation, t) : "",
          step.comment ? t("requests.quotedComment", { comment: step.comment }) : "",
        ].filter(Boolean);
        events.push({
          id: `item-${item.id}-rejected-${step.step}-${idx}`,
          itemId: item.id,
          at: step.at,
          marker: "error",
          title: `${t("requests.activityRejected")} · ${itemName}`,
          subtitle: subParts.join(" · "),
        });
      } else if (step.stage === "provisioning" && step.at) {
        events.push({
          id: `item-${item.id}-provisioning-${idx}`,
          itemId: item.id,
          at: step.at,
          marker: "system",
          title: `${t(item.kind === "level" ? "requests.levelApplying" : "requests.activityGranting")} · ${itemName}`,
          subtitle: [
            t("requests.activityAutomatically"),
            item.entitlement.system.name,
            step.attempts && step.attempts > 0
              ? t("requests.grantAttempt", { count: step.attempts })
              : "",
            step.reason ? getReasonText(locale, "connector", step.reason) : "",
          ]
            .filter(Boolean)
            .join(" · "),
        });
      } else if (step.stage === "provisioned") {
        events.push({
          id: `item-${item.id}-provisioned-${idx}`,
          itemId: item.id,
          at: step.at,
          marker: "system",
          title: `${t(item.kind === "level" ? "requests.levelApplied" : "requests.activityGranted")} · ${itemName}`,
          subtitle: [
            t("requests.activityAutomatically"),
            item.entitlement.system.name,
            step.outcome ? formatGrantOutcome(step.outcome, t) : "",
            item.requestedUntil
              ? t("requests.activeUntil", { date: formatUtcDate(item.requestedUntil, locale) })
              : t("common.noExpiry"),
          ]
            .filter(Boolean)
            .join(" · "),
        });
      } else if (step.stage === "failed" && step.at) {
        events.push({
          id: `item-${item.id}-failed-${idx}`,
          itemId: item.id,
          at: step.at,
          marker: "error",
          title: `${t("requests.activityFailed")} · ${itemName}`,
          subtitle: [
            t("requests.activityAutomatically"),
            item.entitlement.system.name,
            getReasonText(locale, "connector", step.reason),
            step.attempts && step.attempts > 0 ? formatAttemptsCount(step.attempts, locale, t) : "",
          ]
            .filter(Boolean)
            .join(" · "),
        });
      } else if (step.stage === "cancelled") {
        const reasonText = getCancelReasonText(step.reason, locale);
        const actorLabel =
          step.reason === "author_cancelled"
            ? detail.author.fullName
            : t("requests.activityAutomatically");
        const subParts = [
          actorLabel,
          reasonText,
          step.comment ? t("requests.quotedComment", { comment: step.comment }) : "",
        ].filter(Boolean);
        events.push({
          id: `item-${item.id}-cancelled-${idx}`,
          itemId: item.id,
          at: step.at ?? detail.createdAt,
          marker: step.reason === "author_cancelled" ? "human" : "system",
          title: `${t("requests.activityCancelled")} · ${itemName}`,
          subtitle: subParts.join(" · "),
        });
      }
    }
  }

  const lastTimeByItem = new Map<number, number>();
  return events
    .map((event) => {
      let time = Date.parse(event.at);
      if (event.itemId !== undefined) {
        // A task can inherit the transaction start time, earlier than its decision.
        time = Math.max(time, lastTimeByItem.get(event.itemId) ?? Date.parse(detail.createdAt));
        lastTimeByItem.set(event.itemId, time);
      }
      return { event, time };
    })
    .reverse()
    .sort((a, b) => b.time - a.time)
    .map(({ event }) => ({
      id: event.id,
      timeLabel: formatDateTime(event.at, locale),
      marker: event.marker,
      title: event.title,
      subtitle: event.subtitle,
    }));
}
