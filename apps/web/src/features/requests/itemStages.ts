import type { RequestDetail, RequestItemDetail } from "@dopusk/contract";
import { formatDateTime, formatUtcDate, getReasonText, type Locale } from "@dopusk/i18n";
import type { StepState } from "@dopusk/ui";
import { getCancelReasonText, type TranslatorFn } from "./requestFormatters";

type StageState = "done" | "waiting" | "running" | "failed" | "closed" | "upcoming";

export interface StageRow {
  label: string;
  detail?: string;
  at?: string;
}

export interface ItemStage extends StageRow {
  id: "submitted" | "approval" | "granting" | "active";
  state: StageState;
  steps?: StageRow[];
}

const miniState: Record<StageState, StepState> = {
  done: "done",
  waiting: "current",
  running: "current",
  failed: "error",
  closed: "upcoming",
  upcoming: "upcoming",
};

export function buildItemStages(
  item: RequestItemDetail,
  request: Pick<RequestDetail, "author" | "beneficiary" | "createdAt">,
  locale: Locale,
  t: TranslatorFn,
  accessLocation: "myAccess" | "person",
) {
  const { timeline } = item;
  const submitted = timeline.find((step) => step.stage === "submitted");
  const decisions = timeline.filter(
    (step) => step.stage === "approved" || step.stage === "rejected",
  );
  const awaiting = timeline.find((step) => step.stage === "awaiting_approval");
  const newestFirst = [...timeline].reverse();
  const cancelled = newestFirst.find((step) => step.stage === "cancelled");
  const granting = newestFirst.find((step) => step.stage === "provisioning");
  const granted = newestFirst.find((step) => step.stage === "provisioned");
  const failed = newestFirst.find((step) => step.stage === "failed");
  const submissionAt = submitted?.at ?? request.createdAt;
  const submitter = submitted?.actor ?? request.author;
  const system = item.entitlement.system.name;
  const term = item.requestedUntil
    ? t("requests.activeUntil", { date: formatUtcDate(item.requestedUntil, locale) })
    : t("common.noExpiry");
  const lastDecision = decisions.at(-1);
  const stepsTotal = awaiting?.stepsTotal ?? item.stepsTotal;
  const approvalStep =
    awaiting?.step ?? item.currentStep ?? Math.min(stepsTotal, decisions.length + 1);
  const waitingSince = lastDecision?.at ?? submissionAt;
  const approvers = awaiting?.approvers ?? item.currentApprovers;
  const approverNames = approvers?.people?.map((person) => person.fullName).join(", ");
  const waitingFor = approvers?.noApprover
    ? t("requests.nowNoApprover")
    : t(
        !approvers
          ? "status.pending"
          : approvers.kind === "owners"
            ? "requests.waitingForOwners"
            : approvers.kind === "owners_or_admins"
              ? "requests.waitingForOwnersOrAdmins"
              : "requests.waitingForAdmins",
      );
  const waitingDetail = [waitingFor, approverNames].filter(Boolean).join(" · ");
  const decisionRows = decisions.map((step) => ({
    label: t("requests.stageStep", { step: step.step }),
    detail: [
      step.actor.fullName,
      (item.status === "pending" || decisions.length > 1) &&
        t(step.stage === "approved" ? "requests.activityApproved" : "requests.activityRejected"),
      step.comment && t("requests.quotedComment", { comment: step.comment }),
    ]
      .filter(Boolean)
      .join(" · "),
    at: step.at,
  }));
  const lastDecisionRow = decisionRows.at(-1);
  const cancelReason = getCancelReasonText(cancelled?.reason ?? item.cancelReason, locale);
  const cancelDetail = [
    cancelReason,
    cancelled?.comment && t("requests.quotedComment", { comment: cancelled.comment }),
  ]
    .filter(Boolean)
    .join(" · ");
  const failureReason = getReasonText(locale, "connector", failed?.reason ?? "unknown");
  const stamp = (at?: string) => (at ? formatDateTime(at, locale, { style: "shortMonth" }) : "");
  const summarize = (...parts: string[]) => parts.filter(Boolean).join(" · ");

  const approval: ItemStage = {
    id: "approval",
    label: t("requests.activityApproved"),
    state: "done",
    detail: decisionRows.length === 1 ? lastDecisionRow?.detail : undefined,
    at: decisionRows.length === 1 ? lastDecisionRow?.at : undefined,
    steps: decisionRows.length > 1 ? decisionRows : undefined,
  };
  const grant: ItemStage = {
    id: "granting",
    label: t("requests.stepGranting"),
    state: "upcoming",
    detail: system,
  };
  const active: ItemStage = {
    id: "active",
    label: t("requests.stepActive"),
    state: "upcoming",
    detail: term,
  };

  let summary: string;
  switch (item.status) {
    case "pending":
      approval.label = t("requests.stepApproval");
      approval.state = "waiting";
      approval.detail = t("requests.nowStepOf", { step: approvalStep, total: stepsTotal });
      approval.at = undefined;
      approval.steps = [
        ...decisionRows,
        {
          label: t("requests.stageStep", { step: approvalStep }),
          detail: waitingDetail,
          at: waitingSince,
        },
      ];
      summary = summarize(approval.detail, waitingFor, stamp(waitingSince), term);
      break;
    case "rejected":
      approval.label = t("requests.stepRejected");
      approval.state = "failed";
      summary = summarize(
        approval.label,
        lastDecision?.actor.fullName ?? "",
        stamp(lastDecision?.at),
      );
      break;
    case "cancelled":
      approval.label = t("requests.stepCancelled");
      approval.state = "closed";
      approval.detail = cancelDetail;
      approval.at = cancelled?.at;
      approval.steps = decisionRows;
      summary = summarize(approval.label, cancelReason, stamp(cancelled?.at));
      break;
    case "approved":
      grant.state = "running";
      grant.at = granting?.at;
      summary = summarize(t("requests.summaryGranting", { system }), stamp(grant.at), term);
      break;
    case "failed":
      grant.label = t("requests.stepFailed");
      grant.state = "failed";
      grant.detail = summarize(failureReason, system);
      grant.at = failed?.at;
      summary = summarize(
        t("requests.notGrantedReason", { reason: failureReason }),
        system,
        stamp(grant.at),
      );
      break;
    case "provisioned":
      grant.label = t("requests.activityGranted");
      grant.state = "done";
      grant.at = granted?.at;
      active.state = "done";
      summary = summarize(
        grant.label,
        stamp(grant.at),
        term,
        t(accessLocation === "myAccess" ? "requests.inMyAccess" : "requests.inPerson"),
      );
      break;
  }

  if (granting?.at && grant.state !== "running") {
    grant.steps = [{ label: t("requests.activityGranting"), at: granting.at }];
  }

  const stages: ItemStage[] = [
    {
      id: "submitted",
      label: t("requests.stepSent"),
      state: "done",
      detail:
        submitter.id === request.beneficiary.id
          ? `${submitter.fullName} · ${t("requests.forThemselves")}`
          : `${submitter.fullName} → ${request.beneficiary.fullName}`,
      at: submissionAt,
    },
    approval,
  ];
  if (item.status !== "cancelled" && item.status !== "rejected") {
    stages.push(grant, active);
  }
  return {
    stages,
    miniStates: [
      miniState.done,
      miniState[approval.state],
      miniState[grant.state],
      miniState[active.state],
    ],
    stageNumber: stages.filter((stage) => stage.state !== "upcoming").length,
    summary,
  };
}
