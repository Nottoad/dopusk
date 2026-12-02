import type { OffboardingProgress, PersonCard } from "@dopusk/contract";
import { formatDateTime, getReasonText, selectPlural } from "@dopusk/i18n";
import {
  Button,
  EmptyState,
  GroupHeader,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  StatusBadge,
  SystemMark,
  useToast,
} from "@dopusk/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { grantKeys, peopleKeys, retryOffboardMutationOptions } from "../../services";
import { summarizeOffboarding } from "./offboardingHelpers";

function SidebarRequestLink({ requestId }: { requestId: number }) {
  const router = useRouter();
  const href = `/requests/${requestId}`;
  return (
    <a
      href={href}
      className="nom"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        void router.navigate({ href });
      }}
    >
      {"№\u00a0"}
      <span className="mono">{String(requestId).padStart(4, "0")}</span>
    </a>
  );
}

export function OffboardingSidebarPanel({
  card,
  offboarding,
}: {
  card: PersonCard;
  offboarding: OffboardingProgress;
}) {
  const { t, locale } = useI18n();
  const summary = summarizeOffboarding(offboarding);

  const statusBadge =
    summary.failedCount > 0
      ? { label: t("offboarding.status.failed"), tone: "err" as const, shape: "cross" as const }
      : summary.isInProgress
        ? {
            label: t("offboarding.status.inProgress"),
            tone: "now" as const,
            shape: "progress" as const,
          }
        : {
            label: t("offboarding.status.completed"),
            tone: "default" as const,
            shape: "check" as const,
          };

  return (
    <Panel>
      <PanelHeader title={t("offboarding.sidebar.title")} />
      <PanelBody pad>
        <dl className="dl">
          <div>
            <dt>{t("offboarding.sidebar.status")}</dt>
            <dd>
              <StatusBadge
                label={statusBadge.label}
                tone={statusBadge.tone}
                shape={statusBadge.shape}
              />
            </dd>
          </div>
          <div>
            <dt>{t("offboarding.sidebar.startedAt")}</dt>
            <dd className="mono">{formatDateTime(offboarding.startedAt, locale)}</dd>
          </div>
          {offboarding.closedAt ? (
            <div>
              <dt>{t("offboarding.sidebar.closedAt")}</dt>
              <dd className="mono">{formatDateTime(offboarding.closedAt, locale)}</dd>
            </div>
          ) : null}
          {card.authUser ? (
            <div>
              <dt>{t("offboarding.sidebar.signIn")}</dt>
              <dd>
                {card.authUser.banned ? (
                  <StatusBadge label={t("people.signInBlocked")} tone="err" shape="cross" />
                ) : (
                  <StatusBadge label={t("status.active")} tone="default" shape="check" />
                )}
              </dd>
            </div>
          ) : null}
          <div>
            <dt>{t("offboarding.sidebar.request")}</dt>
            <dd>
              <SidebarRequestLink requestId={offboarding.requestId} />
            </dd>
          </div>
        </dl>
      </PanelBody>
    </Panel>
  );
}

export function OffboardingNowBannerPanel({
  card,
  onOpenOffboardingTab,
}: {
  card: PersonCard;
  onOpenOffboardingTab: () => void;
}) {
  const { t, locale } = useI18n();
  const offboarding = card.offboarding;
  if (!offboarding) return null;

  const summary = summarizeOffboarding(offboarding);
  if (!summary.isInProgress && summary.failedCount === 0) {
    return null;
  }

  return (
    <Panel>
      <PanelHeader
        title={t("offboarding.nowTitle")}
        subtitle={
          summary.totalSteps > 0
            ? t("offboarding.now.progressSubtitle", {
                done: summary.doneSteps,
                total: summary.totalSteps,
              })
            : undefined
        }
      />
      <PanelBody>
        <div className="li" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div className="col w-full sm:w-auto sm:flex-1 min-w-0" style={{ gap: 4 }}>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {summary.failedCount > 0 ? (
                <StatusBadge
                  label={selectPlural(summary.failedCount, locale, {
                    one: t("offboarding.now.failedOne", { count: summary.failedCount }),
                    few: t("offboarding.now.failedFew", { count: summary.failedCount }),
                    other: t("offboarding.now.failedOther", { count: summary.failedCount }),
                  })}
                  tone="err"
                  shape="cross"
                />
              ) : (
                <StatusBadge
                  label={t("offboarding.now.inProgressTitle")}
                  tone="now"
                  shape="progress"
                />
              )}
            </div>
            <span className="sm mu">
              {summary.failedCount > 0
                ? t("offboarding.now.failedBody")
                : t("offboarding.now.inProgressBody")}
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenOffboardingTab}>
            {t("offboarding.now.openSteps")}
          </Button>
        </div>
      </PanelBody>
    </Panel>
  );
}

export interface OffboardingProgressViewProps {
  card: PersonCard;
  canStartOffboard: boolean;
  onOpenOffboardDialog: () => void;
  canReactivate?: boolean;
  onOpenReactivateDialog?: () => void;
}

export function OffboardingProgressView({
  card,
  canStartOffboard,
  onOpenOffboardDialog,
  canReactivate = false,
  onOpenReactivateDialog,
}: OffboardingProgressViewProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const retryMutation = useMutation(retryOffboardMutationOptions());
  const [retryError, setRetryError] = useState<string | null>(null);

  const { person, offboarding } = card;

  const handleRetryFailed = async () => {
    setRetryError(null);
    try {
      const res = await retryMutation.mutateAsync(person.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: peopleKeys.detail(person.id) }),
        queryClient.invalidateQueries({ queryKey: grantKeys.all }),
      ]);
      toast.showSuccess(t("offboarding.toastRetryStarted", { count: res.tasks.length }));
    } catch (err) {
      setRetryError(getErrorDisplay(err, locale).description);
    }
  };

  if (!offboarding) {
    if (person.status === "disabled") {
      return (
        <Panel>
          <PanelHeader title={t("offboarding.nowTitle")} />
          <PanelBody pad>
            <div className="col" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <StatusBadge label={t("people.statusDisabled")} tone="muted" shape="cross" />
                <span className="b">
                  {person.disabledAt
                    ? t("offboarding.now.completedTitle", {
                        date: formatDateTime(person.disabledAt, locale),
                      })
                    : t("offboarding.now.completedTitleNoDate")}
                </span>
              </div>
              <p className="mu">{t("offboarding.now.completedBody")}</p>
            </div>
          </PanelBody>
          {canReactivate && onOpenReactivateDialog ? (
            <PanelFooter
              note={t("offboarding.reactivateHint")}
              actions={
                <Button variant="secondary" size="sm" onClick={onOpenReactivateDialog}>
                  {t("people.admin.reactivate.action")}
                </Button>
              }
            />
          ) : null}
        </Panel>
      );
    }

    return (
      <Panel>
        <PanelHeader title={t("people.tab.offboarding")} />
        <PanelBody>
          <EmptyState
            variant="inline"
            title={t("offboarding.notStartedTitle")}
            description={t("offboarding.notStartedBody")}
            action={
              canStartOffboard ? (
                <Button variant="danger" size="sm" onClick={onOpenOffboardDialog}>
                  {t("offboarding.action.start")}
                </Button>
              ) : undefined
            }
          />
        </PanelBody>
      </Panel>
    );
  }

  const summary = summarizeOffboarding(offboarding);
  const completedAt = offboarding.closedAt ?? person.disabledAt;
  const retryButtonLabel =
    summary.failedCount === 1
      ? t("common.retry")
      : t("offboarding.action.retryFailedCount", { count: summary.failedCount });

  let nowContent: ReactNode;
  if (summary.failedCount > 0) {
    nowContent = (
      <div className="li" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <div className="col w-full sm:w-auto sm:flex-1 min-w-0" style={{ gap: 4 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <StatusBadge label={t("offboarding.step.failed")} tone="err" shape="cross" />
            <span className="b">
              {selectPlural(summary.failedCount, locale, {
                one: t("offboarding.now.failedOne", { count: summary.failedCount }),
                few: t("offboarding.now.failedFew", { count: summary.failedCount }),
                other: t("offboarding.now.failedOther", { count: summary.failedCount }),
              })}
            </span>
          </div>
          <span className="sm mu">{t("offboarding.now.failedBody")}</span>
          {retryError ? <span className="hint err-tx">{retryError}</span> : null}
        </div>
        <Button
          variant="primary"
          size="sm"
          busy={retryMutation.isPending}
          busyLabel={t("common.sending")}
          onClick={() => void handleRetryFailed()}
        >
          {retryButtonLabel}
        </Button>
      </div>
    );
  } else if (summary.isInProgress) {
    nowContent = (
      <div className="li" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <div className="col w-full sm:w-auto sm:flex-1 min-w-0" style={{ gap: 4 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <StatusBadge label={t("offboarding.status.inProgress")} tone="now" shape="progress" />
            <span className="b">{t("offboarding.now.inProgressTitle")}</span>
          </div>
          <span className="sm mu">{t("offboarding.now.inProgressBody")}</span>
        </div>
      </div>
    );
  } else {
    nowContent = (
      <div className="li" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <div className="col w-full sm:w-auto sm:flex-1 min-w-0" style={{ gap: 4 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <StatusBadge label={t("people.statusDisabled")} tone="muted" shape="cross" />
            <span className="b">
              {completedAt
                ? t("offboarding.now.completedTitle", {
                    date: formatDateTime(completedAt, locale),
                  })
                : t("offboarding.now.completedTitleNoDate")}
            </span>
          </div>
          <span className="sm mu">{t("offboarding.now.completedBody")}</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <Panel>
        <PanelHeader
          title={t("offboarding.nowTitle")}
          subtitle={
            summary.totalSteps > 0
              ? t("offboarding.now.progressSubtitle", {
                  done: summary.doneSteps,
                  total: summary.totalSteps,
                })
              : undefined
          }
        />
        <PanelBody>{nowContent}</PanelBody>
        {person.status === "disabled" && canReactivate && onOpenReactivateDialog ? (
          <PanelFooter
            note={t("offboarding.reactivateHint")}
            actions={
              <Button variant="secondary" size="sm" onClick={onOpenReactivateDialog}>
                {t("people.admin.reactivate.action")}
              </Button>
            }
          />
        ) : null}
      </Panel>

      <Panel>
        <PanelHeader
          title={t("offboarding.stepsTitle")}
          subtitle={summary.isInProgress ? t("offboarding.stepsAutoUpdate") : undefined}
        />
        <PanelBody>
          {offboarding.accounts.length === 0 && offboarding.grants.length === 0 ? (
            <EmptyState
              variant="inline"
              title={t("offboarding.stepsEmptyTitle")}
              description={t("offboarding.stepsEmptyBody")}
            />
          ) : (
            <div>
              {offboarding.accounts.length > 0 ? (
                <>
                  <GroupHeader
                    title={t("offboarding.groupAccounts")}
                    count={offboarding.accounts.length}
                    first
                  />
                  {offboarding.accounts.map((account) => {
                    const isFailed = account.status === "failed";
                    const isDone = account.status === "done";
                    const badge = isFailed
                      ? {
                          label: t("offboarding.step.failed"),
                          tone: "err" as const,
                          shape: "cross" as const,
                        }
                      : isDone
                        ? {
                            label: t("offboarding.step.disabled"),
                            tone: "default" as const,
                            shape: "check" as const,
                          }
                        : {
                            label: t("offboarding.step.inProgress"),
                            tone: "now" as const,
                            shape: "progress" as const,
                          };
                    const subtitle = account.login
                      ? `${t("offboarding.step.accountRole")} · ${account.login}`
                      : t("offboarding.step.accountRole");

                    return (
                      <div
                        key={`account-${account.accountId}`}
                        className="li"
                        style={{ justifyContent: "space-between", flexWrap: "wrap" }}
                      >
                        <div className="row w-full sm:w-auto sm:flex-1 min-w-0" style={{ gap: 12 }}>
                          <SystemMark
                            name={account.system.name}
                            code={account.system.code}
                            mark={account.system.mark}
                            iconAt={account.system.iconAt}
                            size={32}
                          />
                          <div className="col flex-1 min-w-0" style={{ gap: 4 }}>
                            <span className="b cut" title={account.system.name}>
                              {account.system.name}
                            </span>
                            <span className="sm mu cut" title={subtitle}>
                              {subtitle}
                            </span>
                            {isFailed ? (
                              <span className="hint err-tx">
                                {getReasonText(locale, "connector", account.error ?? "unknown")}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="row shrink-0" style={{ gap: 8 }}>
                          <StatusBadge label={badge.label} tone={badge.tone} shape={badge.shape} />
                          {isFailed ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              busy={retryMutation.isPending}
                              busyLabel={t("common.sending")}
                              onClick={() => void handleRetryFailed()}
                            >
                              {t("common.retry")}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </>
              ) : null}

              {offboarding.grants.length > 0 ? (
                <>
                  <GroupHeader
                    title={t("offboarding.groupAccess")}
                    count={offboarding.grants.length}
                    first={offboarding.accounts.length === 0}
                  />
                  {offboarding.grants.map((grant) => {
                    const isFailed = grant.status === "failed";
                    const isRevoked = grant.status === "revoked";
                    const badge = isFailed
                      ? {
                          label: t("offboarding.step.failed"),
                          tone: "err" as const,
                          shape: "cross" as const,
                        }
                      : isRevoked
                        ? {
                            label: t("offboarding.step.revoked"),
                            tone: "default" as const,
                            shape: "check" as const,
                          }
                        : {
                            label: t("offboarding.step.inProgress"),
                            tone: "now" as const,
                            shape: "progress" as const,
                          };

                    return (
                      <div
                        key={`grant-${grant.grantId}`}
                        className="li"
                        style={{ justifyContent: "space-between", flexWrap: "wrap" }}
                      >
                        <div className="row w-full sm:w-auto sm:flex-1 min-w-0" style={{ gap: 12 }}>
                          <SystemMark
                            name={grant.system.name}
                            code={grant.system.code}
                            mark={grant.system.mark}
                            iconAt={grant.system.iconAt}
                            size={32}
                          />
                          <div className="col flex-1 min-w-0" style={{ gap: 4 }}>
                            <span className="b cut" title={grant.entitlementName}>
                              {grant.entitlementName}
                            </span>
                            <span className="sm mu cut" title={grant.system.name}>
                              {grant.system.name}
                            </span>
                            {isFailed ? (
                              <span className="hint err-tx">
                                {getReasonText(locale, "connector", grant.error ?? "unknown")}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="row shrink-0" style={{ gap: 8 }}>
                          <StatusBadge label={badge.label} tone={badge.tone} shape={badge.shape} />
                          {isFailed ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              busy={retryMutation.isPending}
                              busyLabel={t("common.sending")}
                              onClick={() => void handleRetryFailed()}
                            >
                              {t("common.retry")}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </>
              ) : null}
            </div>
          )}
        </PanelBody>
        <PanelFooter note={t("offboarding.stepsFooter")} />
      </Panel>
    </>
  );
}
