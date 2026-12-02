import type { ConnectorErrorReason, RequestItemDetail } from "@dopusk/contract";
import { formatDate, formatDateTime, getReasonText } from "@dopusk/i18n";
import {
  ActivityLog,
  Avatar,
  Button,
  ChevronDownIcon,
  EmptyState,
  MiniProgress,
  MoreHorizontalIcon,
  PageHead,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  PopoverMenu,
  ProgressSteps,
  SkeletonRows,
  StatusBadge,
  Summary,
  type SummarySegment,
  SystemMark,
  Tag,
  TwoApprovals,
  UserCogIcon,
  UsersIcon,
  useToast,
} from "@dopusk/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  cancelRequestItemMutationOptions,
  cancelRequestMutationOptions,
  canRequestForOthers,
  closeGrantMutationOptions,
  decideRequestItemMutationOptions,
  meQueryOptions,
  requestDetailQueryOptions,
  requestKeys,
  retryGrantMutationOptions,
  useEffectiveSettings,
} from "../../services";
import {
  getOnboardingBeneficiaryStatusBadge,
  getOnboardingPageLead,
  OnboardingNowAccountRow,
  OnboardingStepsPanel,
} from "../onboarding/OnboardingRequestSection";
import { BlockErrorState, LostConnectionBanner } from "../shell/StateScreens";
import { useJobPoll } from "../tasks/useJobPoll";
import {
  CancelItemDialog,
  CancelRequestDialog,
  CloseFailedItemDialog,
  RejectItemDialog,
} from "./RequestActionDialogs";
import {
  buildRequestActivity,
  formatActivityShowMoreLabel,
  formatAllGrantedLabel,
  formatCurrentApprovers,
  formatRequestDetailTitle,
  formatRequestNumber,
  formatRequestNumberPrefix,
  formatSummaryGrantedUnit,
  getAvatarKind,
  getCancelledCommentFromItem,
  getCancelReasonText,
  getConnectorReasonDetail,
  getFailedReasonFromItem,
  getItemProgressModel,
  getItemStatusBadgeProps,
  getPersonInitials,
  getRequestTypeLabel,
} from "./requestFormatters";

export interface RequestDetailViewProps {
  requestId: number;
}

function CatalogCartLink({
  itemIds,
  className,
  children,
}: {
  itemIds: string;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const href = `/catalog?panel=cart&items=${encodeURIComponent(itemIds)}`;

  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
          return;
        }
        e.preventDefault();
        void router.navigate({ href });
      }}
    >
      {children}
    </a>
  );
}

function GrantTaskPoller({
  grantId,
  taskId,
  resourceName,
  mode,
  onDone,
  onFailed,
}: {
  grantId: number;
  taskId: number;
  resourceName: string;
  mode: "retry" | "close";
  onDone: (grantId: number, resourceName: string, mode: "retry" | "close") => void;
  onFailed: (grantId: number, mode: "retry" | "close", reason: ConnectorErrorReason) => void;
}) {
  useJobPoll({
    taskId,
    onSuccess: () => onDone(grantId, resourceName, mode),
    onError: (task) => onFailed(grantId, mode, task?.error ?? "unknown"),
  });
  return null;
}

function AdminFailureGuidance({
  reason,
  actionText,
}: {
  reason: ConnectorErrorReason;
  actionText?: string;
}) {
  const { t } = useI18n();
  const showCatalogLink = reason === "group_missing" || reason === "role_missing";
  const showSystemsLink =
    reason === "account_missing" ||
    reason === "system_denied" ||
    reason === "system_unavailable" ||
    reason === "mail_not_configured";

  return (
    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      {actionText ? <span className="sm mu">{actionText}</span> : null}
      {showCatalogLink ? (
        <Link to={"/admin/catalog" as "/"} className="sm">
          {t("requests.openCatalogAdmin")}
        </Link>
      ) : showSystemsLink ? (
        <Link to="/admin/systems" className="sm">
          {t("requests.openSystemsAdmin")}
        </Link>
      ) : null}
    </div>
  );
}

export function RequestDetailView({ requestId }: RequestDetailViewProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const meQuery = useQuery(meQueryOptions());
  const settingsQuery = useEffectiveSettings();

  const detailQuery = useQuery({
    ...requestDetailQueryOptions(requestId),
    enabled: Number.isInteger(requestId) && requestId > 0,
    refetchInterval: (q) => {
      const data = q.state.data;
      if (!data) return false;
      const hasUnfinishedItem = data.items.some(
        (item) => item.status === "pending" || item.status === "approved",
      );
      const hasUnfinishedAccount =
        data.accountStep?.status === "awaiting_approval" || data.accountStep?.status === "creating";
      return hasUnfinishedItem || hasUnfinishedAccount ? 5_000 : false;
    },
    refetchIntervalInBackground: false,
  });

  const cancelRequestMutation = useMutation(cancelRequestMutationOptions());
  const cancelItemMutation = useMutation(cancelRequestItemMutationOptions());
  const decideMutation = useMutation(decideRequestItemMutationOptions());
  const retryGrantMutation = useMutation(retryGrantMutationOptions());
  const closeGrantMutation = useMutation(closeGrantMutationOptions());

  const [cancelRequestOpen, setCancelRequestOpen] = useState(false);
  const [cancelRequestError, setCancelRequestError] = useState<string | undefined>(undefined);
  const [cancelItemTarget, setCancelItemTarget] = useState<RequestItemDetail | null>(null);
  const [cancelItemError, setCancelItemError] = useState<string | undefined>(undefined);
  const [rejectTarget, setRejectTarget] = useState<RequestItemDetail | null>(null);
  const [rejectError, setRejectError] = useState<string | undefined>(undefined);
  const [closeTarget, setCloseTarget] = useState<RequestItemDetail | null>(null);
  const [closeError, setCloseError] = useState<string | undefined>(undefined);
  const [approvingItemId, setApprovingItemId] = useState<number | null>(null);
  const [retryingGrantId, setRetryingGrantId] = useState<number | null>(null);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<number, boolean>>({});
  const [showAllActivity, setShowAllActivity] = useState(false);
  const [grantTasks, setGrantTasks] = useState<
    Record<number, { taskId: number; resourceName: string; mode: "retry" | "close" }>
  >({});
  const [itemActionErrors, setItemActionErrors] = useState<Record<number, string>>({});
  const [grantTaskErrors, setGrantTaskErrors] = useState<Record<number, string>>({});

  const me = meQuery.data;
  const isAdmin = me?.role === "admin";
  const effectiveSettings = settingsQuery.data;
  const detail = detailQuery.data;

  const invalidateRequestQueries = () => {
    void queryClient.invalidateQueries({ queryKey: requestKeys.detail(requestId) });
    void queryClient.invalidateQueries({ queryKey: requestKeys.all });
  };

  const clearItemActionError = (itemId: number) => {
    setItemActionErrors((prev) => {
      if (!(itemId in prev)) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const clearGrantTaskError = (grantId: number) => {
    setGrantTaskErrors((prev) => {
      if (!(grantId in prev)) return prev;
      const next = { ...prev };
      delete next[grantId];
      return next;
    });
  };

  const handleCancelRequest = (comment: string | undefined) => {
    setCancelRequestError(undefined);
    cancelRequestMutation.mutate(
      { id: requestId, body: comment ? { comment } : {} },
      {
        onSuccess: (updated) => {
          queryClient.setQueryData(requestKeys.detail(requestId), updated);
          invalidateRequestQueries();
          setCancelRequestOpen(false);
          toast.showSuccess(
            t("requests.toastRequestCancelled", { id: formatRequestNumber(requestId) }),
          );
        },
        onError: (err) => {
          const display = getErrorDisplay(err, locale);
          if (err instanceof ApiError && err.is("conflict")) {
            setCancelRequestOpen(false);
            toast.showConflict(display.description);
            invalidateRequestQueries();
            return;
          }
          if (err instanceof ApiError && err.is("forbidden")) {
            invalidateRequestQueries();
          }
          setCancelRequestError(display.description);
        },
      },
    );
  };

  const handleCancelItem = (comment: string | undefined) => {
    if (!cancelItemTarget) return;
    const targetId = cancelItemTarget.id;
    const itemName = cancelItemTarget.entitlement.name;
    setCancelItemError(undefined);
    clearItemActionError(targetId);
    cancelItemMutation.mutate(
      { id: targetId, body: comment ? { comment } : {} },
      {
        onSuccess: () => {
          invalidateRequestQueries();
          setCancelItemTarget(null);
          toast.showSuccess(t("requests.toastItemCancelled", { resource: itemName }));
        },
        onError: (err) => {
          const display = getErrorDisplay(err, locale);
          if (err instanceof ApiError && err.is("conflict")) {
            setCancelItemTarget(null);
            toast.showConflict(display.description);
            invalidateRequestQueries();
            return;
          }
          if (err instanceof ApiError && err.is("forbidden")) {
            invalidateRequestQueries();
          }
          setCancelItemError(display.description);
        },
      },
    );
  };

  const handleApproveItem = (item: RequestItemDetail) => {
    if (!detail) return;
    setApprovingItemId(item.id);
    clearItemActionError(item.id);
    decideMutation.mutate(
      { id: item.id, body: { decision: "approved" } },
      {
        onSuccess: () => {
          setApprovingItemId(null);
          invalidateRequestQueries();
          toast.showSuccess(
            t("requests.toastApproved", {
              resource: item.entitlement.name,
              person: detail.beneficiary.fullName,
            }),
          );
        },
        onError: (err) => {
          setApprovingItemId(null);
          const display = getErrorDisplay(err, locale);
          if (err instanceof ApiError && err.is("conflict")) {
            toast.showConflict(display.description);
            invalidateRequestQueries();
          } else {
            setItemActionErrors((prev) => ({ ...prev, [item.id]: display.description }));
            invalidateRequestQueries();
          }
        },
      },
    );
  };

  const handleRejectItem = (comment: string) => {
    if (!rejectTarget) return;
    const targetId = rejectTarget.id;
    const resource = rejectTarget.entitlement.name;
    setRejectError(undefined);
    clearItemActionError(targetId);
    decideMutation.mutate(
      { id: targetId, body: { decision: "rejected", comment } },
      {
        onSuccess: () => {
          setRejectTarget(null);
          invalidateRequestQueries();
          toast.showSuccess(t("requests.toastRejected", { resource }));
        },
        onError: (err) => {
          const display = getErrorDisplay(err, locale);
          if (err instanceof ApiError && err.is("conflict")) {
            setRejectTarget(null);
            toast.showConflict(display.description);
            invalidateRequestQueries();
          } else {
            if (err instanceof ApiError && err.is("forbidden")) {
              invalidateRequestQueries();
            }
            setRejectError(display.description);
          }
        },
      },
    );
  };

  const handleRetryGrant = (item: RequestItemDetail) => {
    if (!item.grantId) return;
    const grantId = item.grantId;
    clearItemActionError(item.id);
    clearGrantTaskError(grantId);
    setRetryingGrantId(grantId);
    retryGrantMutation.mutate(grantId, {
      onSuccess: (accepted) => {
        setRetryingGrantId(null);
        setGrantTasks((prev) => ({
          ...prev,
          [grantId]: {
            taskId: accepted.taskId,
            resourceName: item.entitlement.name,
            mode: "retry",
          },
        }));
      },
      onError: (err) => {
        setRetryingGrantId(null);
        const display = getErrorDisplay(err, locale);
        if (err instanceof ApiError && err.is("conflict")) {
          toast.showConflict(display.description);
          invalidateRequestQueries();
        } else {
          setItemActionErrors((prev) => ({ ...prev, [item.id]: display.description }));
          invalidateRequestQueries();
        }
      },
    });
  };

  const handleCloseGrant = () => {
    if (!closeTarget?.grantId) return;
    const grantId = closeTarget.grantId;
    const resourceName = closeTarget.entitlement.name;
    setCloseError(undefined);
    clearItemActionError(closeTarget.id);
    clearGrantTaskError(grantId);
    closeGrantMutation.mutate(grantId, {
      onSuccess: (accepted) => {
        setCloseTarget(null);
        setGrantTasks((prev) => ({
          ...prev,
          [grantId]: {
            taskId: accepted.taskId,
            resourceName,
            mode: "close",
          },
        }));
      },
      onError: (err) => {
        if (err instanceof ApiError && err.is("forbidden")) {
          invalidateRequestQueries();
        }
        setCloseError(getErrorDisplay(err, locale).description);
      },
    });
  };

  const activityEntries = useMemo(
    () => (detail ? buildRequestActivity(detail, locale, t) : []),
    [detail, locale, t],
  );

  if (!Number.isInteger(requestId) || requestId <= 0) {
    return (
      <Panel>
        <EmptyState
          art="notfound"
          title={t("state.notFoundTitle")}
          description={t("requests.notFoundById", { id: String(requestId) })}
          action={
            <Link to="/requests" className="btn s">
              {t("requests.openRequests")}
            </Link>
          }
        />
      </Panel>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="stack">
        <Panel>
          <SkeletonRows rows={2} />
        </Panel>
        <Panel>
          <SkeletonRows rows={4} />
        </Panel>
      </div>
    );
  }

  if (detailQuery.isError && !detail) {
    if (detailQuery.error instanceof ApiError) {
      if (detailQuery.error.is("not_found")) {
        return (
          <Panel>
            <EmptyState
              art="notfound"
              title={t("state.notFoundTitle")}
              description={t("requests.notFoundById", { id: formatRequestNumber(requestId) })}
              action={
                <Link to="/requests" className="btn s">
                  {t("requests.openRequests")}
                </Link>
              }
            />
          </Panel>
        );
      }
      if (detailQuery.error.is("forbidden")) {
        return (
          <Panel>
            <EmptyState
              art="forbidden"
              title={t("state.noAccessTitle")}
              description={t("requests.noAccessDetail")}
              action={
                <Link to="/requests" className="btn s">
                  {t("requests.openRequests")}
                </Link>
              }
            />
          </Panel>
        );
      }
    }
    return (
      <Panel>
        <BlockErrorState
          description={getErrorDisplay(detailQuery.error, locale).description}
          onRetry={() => void detailQuery.refetch()}
        />
      </Panel>
    );
  }

  if (!detail) {
    return null;
  }

  const isRequester = me?.person.id === detail.author.id;
  const isRecipient = me?.person.id === detail.beneficiary.id;
  const isSelfRequest = detail.author.id === detail.beneficiary.id;
  const hasAnyDecision = detail.items.some((i) => i.decisions.length > 0);
  const hasPendingItems = detail.items.some((i) => i.status === "pending");

  const grantedCount = detail.items.filter((i) => i.status === "provisioned").length;
  const needsDecisionCount = detail.items.filter(
    (i) => i.status === "pending" && i.canDecide,
  ).length;
  const awaitingOrGrantingCount = detail.items.filter(
    (i) => (i.status === "pending" && !i.canDecide) || i.status === "approved",
  ).length;
  const failedCount = detail.items.filter((i) => i.status === "failed").length;
  const rejectedCount = detail.items.filter((i) => i.status === "rejected").length;
  const cancelledCount = detail.items.filter((i) => i.status === "cancelled").length;

  const summarySegments: SummarySegment[] = [];
  if (grantedCount > 0) {
    summarySegments.push({
      tone: "ink",
      value: grantedCount,
      label: t("requests.summarySegGranted"),
    });
  }
  if (needsDecisionCount > 0) {
    summarySegments.push({
      tone: "now",
      value: needsDecisionCount,
      label: t("requests.summarySegNeedsDecision"),
    });
  }
  if (awaitingOrGrantingCount > 0) {
    summarySegments.push({
      tone: "now-o",
      value: awaitingOrGrantingCount,
      label: t("requests.summarySegPending"),
    });
  }
  if (failedCount > 0) {
    summarySegments.push({
      tone: "err",
      value: failedCount,
      label: t("requests.summarySegFailed"),
    });
  }
  if (rejectedCount > 0) {
    summarySegments.push({
      tone: "err",
      value: rejectedCount,
      label: t("requests.summarySegRejected"),
    });
  }
  if (cancelledCount > 0) {
    summarySegments.push({
      tone: "neutral",
      value: cancelledCount,
      label: t("requests.summarySegCancelled"),
    });
  }

  const nowItems = detail.items.filter(
    (item) => item.status === "pending" || item.status === "approved" || item.status === "failed",
  );
  const primaryNowItemId = nowItems.find(
    (item) =>
      (item.status === "failed" &&
        isAdmin &&
        item.grantId !== undefined &&
        !grantTasks[item.grantId]) ||
      (item.status === "pending" && item.canDecide),
  )?.id;

  const visibleActivity = showAllActivity ? activityEntries : activityEntries.slice(0, 8);
  const requestTypeLabel = getRequestTypeLabel(
    detail.kind,
    detail.items.some((i) => i.kind === "extension"),
    t,
  );

  const isApprover =
    needsDecisionCount > 0 ||
    detail.items.some((i) => i.decisions.some((d) => d.approver.id === me?.person.id));
  const isReadOnlyViewer = !isRequester && !isRecipient && !isApprover && !isAdmin;
  const canRequestAgain = !isReadOnlyViewer && detail.kind === "access" && detail.items.length > 0;
  const showHeaderActions = detail.canCancel || canRequestAgain;

  const requestAgainIds = detail.items.map((item) => item.entitlement.id).join(",");
  const requestAgainLabel = canRequestForOthers(effectiveSettings, me)
    ? t("requests.requestAgainForOther")
    : t("requests.requestAgain");

  const sidebarNote =
    !detail.canCancel && isRequester && hasAnyDecision && hasPendingItems
      ? t("requests.partialCancelNote")
      : isRecipient && !isRequester && hasPendingItems
        ? t("requests.recipientCancelNote")
        : isReadOnlyViewer
          ? t("requests.readOnlyNote")
          : undefined;

  return (
    <div className="stack">
      {Object.entries(grantTasks).map(([grantIdStr, taskMeta]) => (
        <GrantTaskPoller
          key={`${grantIdStr}-${taskMeta.taskId}`}
          grantId={Number(grantIdStr)}
          taskId={taskMeta.taskId}
          resourceName={taskMeta.resourceName}
          mode={taskMeta.mode}
          onDone={(doneGrantId, resourceName, mode) => {
            setGrantTasks((prev) => {
              const next = { ...prev };
              delete next[doneGrantId];
              return next;
            });
            clearGrantTaskError(doneGrantId);
            invalidateRequestQueries();
            toast.showSuccess(
              mode === "close"
                ? t("requests.toastClosed", { resource: resourceName })
                : t("requests.toastRetried", { resource: resourceName }),
            );
          }}
          onFailed={(failedGrantId, _mode, reason) => {
            setGrantTasks((prev) => {
              const next = { ...prev };
              delete next[failedGrantId];
              return next;
            });
            setGrantTaskErrors((prev) => ({
              ...prev,
              [failedGrantId]: getReasonText(locale, "connector", reason),
            }));
            invalidateRequestQueries();
          }}
        />
      ))}

      <PageHead
        crumbs={
          <>
            <Link to="/requests">{t("requests.title")}</Link>
            <span aria-hidden="true">/</span>
            <span className="nom">
              {formatRequestNumberPrefix(locale)}
              <span className="mono">{formatRequestNumber(detail.id)}</span>
            </span>
          </>
        }
        title={formatRequestDetailTitle(detail, locale, t)}
        lead={
          getOnboardingPageLead(detail, locale, t) ??
          (isRecipient && !isRequester && hasPendingItems
            ? t("reason.auth.author_only")
            : undefined)
        }
        who={
          <>
            <Avatar seed={detail.author.login} kind={getAvatarKind(detail.author)} size={24} />
            <span className="b">{detail.author.fullName}</span>
            {isSelfRequest ? (
              <span>{t("requests.requestedForSelf")}</span>
            ) : isRecipient ? (
              <span>{t("requests.requestedForYou")}</span>
            ) : (
              <>
                <span>{t("requests.requestedForPerson")}</span>
                <Avatar
                  seed={detail.beneficiary.login}
                  kind={getAvatarKind(detail.beneficiary)}
                  size={24}
                />
                <span className="b">{detail.beneficiary.fullName}</span>
              </>
            )}
            {detail.kind === "onboarding" ? (
              <>
                <span aria-hidden="true">·</span>
                <StatusBadge
                  {...getOnboardingBeneficiaryStatusBadge(detail.beneficiary.status, t)}
                />
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <span className="mono">{formatDateTime(detail.createdAt, locale)}</span>
          </>
        }
        summary={
          detail.items.length > 0 ? (
            <Summary
              figure={grantedCount}
              unit={formatSummaryGrantedUnit(grantedCount, detail.items.length, locale, t)}
              tone={
                (failedCount > 0 || detail.accountStep?.status === "failed") && isAdmin
                  ? "err"
                  : needsDecisionCount > 0
                    ? "now"
                    : "default"
              }
              segments={summarySegments}
              ariaLabel={formatSummaryGrantedUnit(grantedCount, detail.items.length, locale, t)}
            />
          ) : undefined
        }
        actions={
          showHeaderActions ? (
            <div className="acts d-only">
              {detail.canCancel ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setCancelRequestError(undefined);
                    setCancelRequestOpen(true);
                  }}
                >
                  {t("requests.cancelRequest")}
                </Button>
              ) : null}
              {canRequestAgain ? (
                <CatalogCartLink itemIds={requestAgainIds} className="btn s">
                  {requestAgainLabel}
                </CatalogCartLink>
              ) : null}
            </div>
          ) : undefined
        }
      />

      {detailQuery.isError ? (
        <LostConnectionBanner
          lastDataAt={detailQuery.dataUpdatedAt}
          onRetry={() => void detailQuery.refetch()}
        />
      ) : null}

      <div className="cols">
        <div className="stack">
          <Panel>
            <PanelHeader title={t("requests.nowTitle")} />
            <PanelBody>
              <OnboardingNowAccountRow
                detail={detail}
                isAdmin={isAdmin}
                isRequester={isRequester}
                onUpdated={invalidateRequestQueries}
              />

              {nowItems.length === 0 ? (
                detail.kind === "onboarding" &&
                (detail.accountStep?.status === "creating" ||
                  detail.accountStep?.status === "failed") ? null : (
                  <div className="li">
                    <StatusBadge
                      label={
                        grantedCount === detail.items.length && detail.items.length > 0
                          ? formatAllGrantedLabel(detail.items.length, locale, t)
                          : t("requests.nowClosed", {
                              date: formatDateTime(detail.closedAt ?? detail.createdAt, locale),
                            })
                      }
                      tone="default"
                      shape={grantedCount === detail.items.length ? "check" : "circle"}
                    />
                  </div>
                )
              ) : (
                nowItems.map((item) => {
                  if (item.status === "failed") {
                    const reason = getFailedReasonFromItem(item);
                    const detailReason = getConnectorReasonDetail(reason, locale, isAdmin);
                    const activeGrantTask = item.grantId ? grantTasks[item.grantId] : undefined;
                    const inlineError =
                      itemActionErrors[item.id] ??
                      (item.grantId ? grantTaskErrors[item.grantId] : undefined);

                    return (
                      <div key={`now-${item.id}`} className="li" style={{ flexWrap: "wrap" }}>
                        <SystemMark
                          name={item.entitlement.system.name}
                          code={item.entitlement.system.code}
                          mark={item.entitlement.system.mark}
                          iconAt={item.entitlement.system.iconAt}
                          size={32}
                        />
                        <div className="col flex-1 min-w-0" style={{ gap: 4 }}>
                          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                            <span className="b">
                              {t("requests.nowNotGranted", { resource: item.entitlement.name })}
                            </span>
                            <Tag tone="err">{t("status.notGranted")}</Tag>
                          </div>
                          {isAdmin ? (
                            <div className="col" style={{ gap: 4 }}>
                              <span className="sm mu">{detailReason.short}</span>
                              <AdminFailureGuidance
                                reason={reason}
                                actionText={detailReason.action}
                              />
                            </div>
                          ) : (
                            <span className="sm mu">
                              {t("requests.nowNotGrantedEmployee", { reason: detailReason.short })}
                            </span>
                          )}
                          {inlineError ? (
                            <span className="sm hint err-tx" role="alert">
                              {inlineError}
                            </span>
                          ) : null}
                        </div>
                        {isAdmin && item.grantId ? (
                          <div className="acts">
                            {activeGrantTask ? (
                              <StatusBadge
                                label={
                                  activeGrantTask.mode === "close"
                                    ? t("status.closing")
                                    : t("status.granting")
                                }
                                tone="now"
                                shape="progress"
                              />
                            ) : (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    setCloseError(undefined);
                                    setCloseTarget(item);
                                  }}
                                >
                                  {t("requests.closeItem")}
                                </Button>
                                <Button
                                  variant={item.id === primaryNowItemId ? "primary" : "secondary"}
                                  size="sm"
                                  busy={retryingGrantId === item.grantId}
                                  busyLabel={t("common.sending")}
                                  onClick={() => handleRetryGrant(item)}
                                >
                                  {t("requests.retryGrant")}
                                </Button>
                              </>
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  }

                  if (item.status === "approved") {
                    return (
                      <div key={`now-${item.id}`} className="li" style={{ flexWrap: "wrap" }}>
                        <SystemMark
                          name={item.entitlement.system.name}
                          code={item.entitlement.system.code}
                          mark={item.entitlement.system.mark}
                          iconAt={item.entitlement.system.iconAt}
                          size={32}
                        />
                        <div className="col flex-1 min-w-0" style={{ gap: 4 }}>
                          <span className="b">
                            {t("requests.nowIsGranting", {
                              resource: item.entitlement.name,
                              system: item.entitlement.system.name,
                            })}
                          </span>
                          <span className="sm mu">{t("requests.nowGrantingHint")}</span>
                        </div>
                        <StatusBadge label={t("status.granting")} tone="now" shape="progress" />
                      </div>
                    );
                  }

                  const approverPeople = item.currentApprovers?.people ?? [];
                  const approvedCount = item.decisions.filter(
                    (d) => d.decision === "approved",
                  ).length;
                  const pendingStep =
                    item.currentStep ?? Math.min(item.stepsTotal, approvedCount + 1);
                  const inlineError = itemActionErrors[item.id];

                  return (
                    <div key={`now-${item.id}`} className="li" style={{ flexWrap: "wrap" }}>
                      <div className="row" style={{ gap: 4 }}>
                        {approverPeople.length > 0 ? (
                          approverPeople
                            .slice(0, 2)
                            .map((p) => (
                              <Avatar key={p.id} seed={p.login} kind={getAvatarKind(p)} size={32} />
                            ))
                        ) : (
                          <span className="av sunk" aria-hidden="true">
                            {item.currentApprovers?.kind === "admins" ? (
                              <UserCogIcon size={16} />
                            ) : (
                              <UsersIcon size={16} />
                            )}
                          </span>
                        )}
                      </div>
                      <div className="col flex-1 min-w-0" style={{ gap: 4 }}>
                        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                          <span className="b">
                            {t("requests.nowAwaitsDecision", { resource: item.entitlement.name })}
                          </span>
                          {item.canDecide ? (
                            <Tag tone="now">{t("common.needsYourDecision")}</Tag>
                          ) : null}
                        </div>
                        <span className="sm mu">
                          {t("requests.nowStepOf", {
                            step: pendingStep,
                            total: item.stepsTotal,
                          })}{" "}
                          · {formatCurrentApprovers(item, t)}
                        </span>
                        {inlineError ? (
                          <span className="sm hint err-tx" role="alert">
                            {inlineError}
                          </span>
                        ) : null}
                      </div>
                      {item.canDecide ? (
                        <div className="acts">
                          <Button
                            variant="tertiary"
                            size="sm"
                            onClick={() => {
                              setRejectError(undefined);
                              setRejectTarget(item);
                            }}
                          >
                            {t("common.reject")}
                          </Button>
                          <Button
                            variant={item.id === primaryNowItemId ? "primary" : "secondary"}
                            size="sm"
                            busy={approvingItemId === item.id}
                            busyLabel={t("requests.approving")}
                            onClick={() => handleApproveItem(item)}
                          >
                            {t("common.approve")}
                          </Button>
                        </div>
                      ) : item.canCancel ? (
                        <div className="acts">
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              setCancelItemError(undefined);
                              setCancelItemTarget(item);
                            }}
                          >
                            {t("requests.cancelItem")}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </PanelBody>
          </Panel>

          <OnboardingStepsPanel
            detail={detail}
            isAdmin={isAdmin}
            onUpdated={invalidateRequestQueries}
          />

          <Panel>
            <PanelHeader title={t("requests.itemsTitle")} subtitle={t("requests.itemsSubtitle")} />
            <PanelBody>
              {detail.items.map((item, idx) => {
                const progress = getItemProgressModel(item, locale, t);
                const badge = getItemStatusBadgeProps(item, t);
                const isExpanded = expandedOverrides[item.id] ?? item.status === "failed";
                const failedReason =
                  item.status === "failed" ? getFailedReasonFromItem(item) : null;
                const cancelledComment =
                  item.status === "cancelled" ? getCancelledCommentFromItem(item) : undefined;
                const step1Decision = item.decisions.find((d) => d.step === 1);
                const step2Decision = item.decisions.find((d) => d.step === 2);
                const approvedCount = item.decisions.filter(
                  (d) => d.decision === "approved",
                ).length;
                const showTwoApprovals =
                  item.stepsTotal === 2 &&
                  item.status !== "rejected" &&
                  item.status !== "cancelled";
                const twoApprovalsStep =
                  item.status === "pending"
                    ? (item.currentStep ?? Math.min(2, approvedCount + 1))
                    : Math.min(2, Math.max(1, approvedCount));
                const inlineItemError = itemActionErrors[item.id];

                return (
                  <div key={item.id} className={idx === 0 ? undefined : "border-t border-line"}>
                    <div className="li" style={{ flexWrap: "wrap", borderTop: 0 }}>
                      <SystemMark
                        name={item.entitlement.system.name}
                        code={item.entitlement.system.code}
                        mark={item.entitlement.system.mark}
                        iconAt={item.entitlement.system.iconAt}
                        size={32}
                      />

                      <div className="col flex-1 min-w-0" style={{ gap: 4 }}>
                        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                          <span className="b cut" title={item.entitlement.name}>
                            {item.entitlement.name}
                          </span>
                          {item.entitlement.approvalClass === "privileged" ? (
                            <Tag>{t("common.privileged")}</Tag>
                          ) : null}
                          {item.kind === "extension" ? (
                            <Tag>{t("requests.typeExtension")}</Tag>
                          ) : null}
                        </div>

                        <div className="sm mu row" style={{ gap: 8, flexWrap: "wrap" }}>
                          <span>{item.entitlement.system.name}</span>
                          <span aria-hidden="true">·</span>
                          <span className="mono cut" title={item.entitlement.code}>
                            {item.entitlement.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.requestedUntil
                              ? formatDate(item.requestedUntil, locale, "short")
                              : t("common.noExpiry")}
                          </span>
                        </div>

                        {showTwoApprovals ? (
                          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                            <TwoApprovals
                              ariaLabel={t("requests.twoApprovalsAria", {
                                done: approvedCount,
                                total: 2,
                              })}
                              steps={[
                                {
                                  approved: step1Decision?.decision === "approved",
                                  initials: step1Decision
                                    ? getPersonInitials(step1Decision.approver)
                                    : undefined,
                                },
                                {
                                  approved: step2Decision?.decision === "approved",
                                  initials: step2Decision
                                    ? getPersonInitials(step2Decision.approver)
                                    : undefined,
                                },
                              ]}
                            />
                            <span className="sm mu">
                              {t("status.approvalStep", {
                                step: twoApprovalsStep,
                                total: 2,
                              })}
                            </span>
                          </div>
                        ) : null}

                        {item.decisions.map((decision) => (
                          <div
                            key={`${item.id}-dec-${decision.step}`}
                            className="row"
                            style={{ gap: 8, flexWrap: "wrap" }}
                          >
                            <Avatar
                              seed={decision.approver.login}
                              kind={getAvatarKind(decision.approver)}
                              size={24}
                            />
                            <span className="sm">
                              {decision.decision === "rejected" && decision.comment
                                ? t("requests.rejectedBy", {
                                    person: decision.approver.fullName,
                                    comment: decision.comment,
                                  })
                                : decision.decision === "rejected"
                                  ? `${t("status.rejected")} · ${decision.approver.fullName}`
                                  : t("requests.approvedBy", {
                                      person: decision.approver.fullName,
                                    })}
                            </span>
                            <span className="sm mu mono">
                              {formatDateTime(decision.decidedAt, locale)}
                            </span>
                          </div>
                        ))}

                        {item.status === "rejected" && !isReadOnlyViewer ? (
                          <div>
                            <CatalogCartLink itemIds={String(item.entitlement.id)} className="sm">
                              {t("requests.requestAgainItem")}
                            </CatalogCartLink>
                          </div>
                        ) : null}

                        {item.status === "cancelled" ? (
                          <div className="col" style={{ gap: 4 }}>
                            <span className="sm mu">
                              {t("requests.cancelledReason", {
                                reason: getCancelReasonText(item.cancelReason, locale),
                              })}
                            </span>
                            {cancelledComment ? (
                              <span className="sm">
                                {t("requests.quotedComment", { comment: cancelledComment })}
                              </span>
                            ) : null}
                          </div>
                        ) : null}

                        {inlineItemError ? (
                          <span className="sm hint err-tx" role="alert">
                            {inlineItemError}
                          </span>
                        ) : null}

                        {failedReason ? (
                          <div className="col" style={{ gap: 4 }}>
                            <span className="sm hint err-tx">
                              {t("requests.notGrantedReason", {
                                reason: getReasonText(locale, "connector", failedReason),
                              })}
                            </span>
                            {isAdmin ? (
                              <AdminFailureGuidance
                                reason={failedReason}
                                actionText={
                                  getConnectorReasonDetail(failedReason, locale, true).action
                                }
                              />
                            ) : null}
                          </div>
                        ) : null}

                        {item.status === "provisioned" ? (
                          <div>
                            {isRecipient ? (
                              <Link to="/" className="sm">
                                {t("requests.openInMyAccess")}
                              </Link>
                            ) : (
                              <Link to={"/people" as "/"} className="sm">
                                {t("requests.openInPerson", {
                                  person: detail.beneficiary.fullName,
                                })}
                              </Link>
                            )}
                          </div>
                        ) : null}
                      </div>

                      <div
                        className="row"
                        style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}
                      >
                        <div className="col" style={{ gap: 4, alignItems: "flex-end" }}>
                          <StatusBadge label={badge.label} tone={badge.tone} shape={badge.shape} />
                          <div className="row" style={{ gap: 8 }}>
                            <MiniProgress
                              states={progress.miniStates}
                              ariaLabel={t("requests.stagesSummary", {
                                stage: progress.stageNumber,
                              })}
                            />
                            <span className="sm mu">
                              {progress.allCompleted
                                ? t("requests.all4Stages")
                                : t("requests.stagesOf4", { stage: progress.stageNumber })}
                            </span>
                          </div>
                        </div>

                        <div className="acts">
                          {item.canDecide ? (
                            <>
                              <Button
                                variant="tertiary"
                                size="sm"
                                onClick={() => {
                                  setRejectError(undefined);
                                  setRejectTarget(item);
                                }}
                              >
                                {t("common.reject")}
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                busy={approvingItemId === item.id}
                                busyLabel={t("requests.approving")}
                                onClick={() => handleApproveItem(item)}
                              >
                                {t("common.approve")}
                              </Button>
                            </>
                          ) : null}

                          {item.canCancel ? (
                            <PopoverMenu
                              trigger={<MoreHorizontalIcon />}
                              triggerLabel={t("common.moreActions")}
                              triggerClassName="btn t i"
                              items={[
                                {
                                  id: `cancel-item-${item.id}`,
                                  label: t("requests.cancelItem"),
                                  danger: true,
                                  onSelect: () => {
                                    setCancelItemError(undefined);
                                    setCancelItemTarget(item);
                                  },
                                },
                              ]}
                            />
                          ) : null}

                          <Button
                            variant="tertiary"
                            size="sm"
                            iconOnly
                            aria-expanded={isExpanded}
                            aria-label={
                              isExpanded
                                ? t("requests.collapseItem", { resource: item.entitlement.name })
                                : t("requests.expandItem", { resource: item.entitlement.name })
                            }
                            onClick={() =>
                              setExpandedOverrides((prev) => ({
                                ...prev,
                                [item.id]: !isExpanded,
                              }))
                            }
                          >
                            <ChevronDownIcon />
                          </Button>
                        </div>
                      </div>
                    </div>

                    {isExpanded ? (
                      <div className="xp col" style={{ gap: 12 }}>
                        <ProgressSteps ariaLabel={t("kit.stepper.aria")} steps={progress.steps} />
                        {item.status === "pending" &&
                        item.currentApprovers?.people &&
                        item.currentApprovers.people.length > 0 ? (
                          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                            {item.currentApprovers.people.map((person) => (
                              <div key={person.id} className="row" style={{ gap: 8 }}>
                                <Avatar
                                  seed={person.login}
                                  kind={getAvatarKind(person)}
                                  size={24}
                                />
                                <span className="sm">{person.fullName}</span>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader
              title={t("requests.activityTitle")}
              subtitle={t("requests.activitySubtitle")}
            />
            <PanelBody>
              <ActivityLog entries={visibleActivity} />
              {activityEntries.length > 8 && !showAllActivity ? (
                <div style={{ padding: 16 }}>
                  <Button variant="tertiary" size="sm" onClick={() => setShowAllActivity(true)}>
                    {formatActivityShowMoreLabel(activityEntries.length - 8, locale, t)}
                  </Button>
                </div>
              ) : null}
            </PanelBody>
          </Panel>
        </div>

        <aside className="stack">
          <Panel>
            <PanelHeader title={t("requests.aboutTitle")} />
            <PanelBody pad>
              <dl className="dl">
                <div>
                  <dt>{t("requests.colType")}</dt>
                  <dd>{requestTypeLabel}</dd>
                </div>
                <div>
                  <dt>{t("requests.colRequestedBy")}</dt>
                  <dd>
                    <span className="row" style={{ gap: 8, minWidth: 0 }}>
                      <Avatar
                        seed={detail.author.login}
                        kind={getAvatarKind(detail.author)}
                        size={24}
                      />
                      <span className="col min-w-0">
                        <span className="cut" title={detail.author.fullName}>
                          {detail.author.fullName}
                        </span>
                        <span className="sm mu mono cut" title={detail.author.login}>
                          {detail.author.login}
                        </span>
                      </span>
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{t("requests.colRecipient")}</dt>
                  <dd>
                    {isSelfRequest ? (
                      <span className="mu">{t("requests.forThemselves")}</span>
                    ) : (
                      <span className="row" style={{ gap: 8, minWidth: 0 }}>
                        <Avatar
                          seed={detail.beneficiary.login}
                          kind={getAvatarKind(detail.beneficiary)}
                          size={24}
                        />
                        <span className="col min-w-0">
                          <span className="cut" title={detail.beneficiary.fullName}>
                            {detail.beneficiary.fullName}
                          </span>
                          <span className="sm mu mono cut" title={detail.beneficiary.login}>
                            {detail.beneficiary.login}
                          </span>
                        </span>
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("requests.aboutJustification")}</dt>
                  <dd>
                    {detail.justification || (
                      <span className="mu">{t("requestForm.justificationNotProvided")}</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("requests.colSent")}</dt>
                  <dd>{formatDateTime(detail.createdAt, locale)}</dd>
                </div>
                {detail.kind === "onboarding" ? (
                  <div>
                    <dt>{t("onboarding.personStatusLabel")}</dt>
                    <dd>
                      <StatusBadge
                        {...getOnboardingBeneficiaryStatusBadge(detail.beneficiary.status, t)}
                      />
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>{t("requests.aboutVisibleTo")}</dt>
                  <dd className="sm mu">
                    {effectiveSettings?.requestVisibility === "participants"
                      ? t("requests.aboutVisibleParticipants")
                      : t("requests.aboutVisibleAll")}
                  </dd>
                </div>
              </dl>
            </PanelBody>
            {sidebarNote ? <PanelFooter note={sidebarNote} /> : null}
          </Panel>
        </aside>
      </div>

      {showHeaderActions ? (
        <div className="m-bar">
          {detail.canCancel && canRequestAgain ? (
            <>
              <PopoverMenu
                trigger={<MoreHorizontalIcon />}
                triggerLabel={t("common.moreActions")}
                triggerClassName="btn s i"
                items={[
                  {
                    id: "mobile-cancel-request",
                    label: t("requests.cancelRequest"),
                    danger: true,
                    onSelect: () => {
                      setCancelRequestError(undefined);
                      setCancelRequestOpen(true);
                    },
                  },
                ]}
              />
              <CatalogCartLink itemIds={requestAgainIds} className="btn s flex-1">
                {requestAgainLabel}
              </CatalogCartLink>
            </>
          ) : detail.canCancel ? (
            <Button
              variant="danger"
              size="sm"
              className="flex-1"
              onClick={() => {
                setCancelRequestError(undefined);
                setCancelRequestOpen(true);
              }}
            >
              {t("requests.cancelRequest")}
            </Button>
          ) : (
            <CatalogCartLink itemIds={requestAgainIds} className="btn s flex-1">
              {requestAgainLabel}
            </CatalogCartLink>
          )}
        </div>
      ) : null}

      <CancelRequestDialog
        open={cancelRequestOpen}
        onOpenChange={setCancelRequestOpen}
        requestId={detail.id}
        busy={cancelRequestMutation.isPending}
        error={cancelRequestError}
        onConfirm={handleCancelRequest}
      />

      <CancelItemDialog
        item={cancelItemTarget}
        onOpenChange={(open) => {
          if (!open) setCancelItemTarget(null);
        }}
        busy={cancelItemMutation.isPending}
        error={cancelItemError}
        onConfirm={handleCancelItem}
      />

      <RejectItemDialog
        item={rejectTarget}
        requestId={detail.id}
        recipientName={detail.beneficiary.fullName}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
        busy={decideMutation.isPending}
        error={rejectError}
        onConfirm={handleRejectItem}
      />

      <CloseFailedItemDialog
        item={closeTarget}
        onOpenChange={(open) => {
          if (!open) setCloseTarget(null);
        }}
        busy={closeGrantMutation.isPending}
        error={closeError}
        onConfirm={handleCloseGrant}
      />
    </div>
  );
}
