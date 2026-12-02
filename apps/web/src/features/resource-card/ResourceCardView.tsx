import type { CatalogDetail } from "@dopusk/contract";
import { formatDate, selectPlural } from "@dopusk/i18n";
import {
  Banner,
  Button,
  PageHead,
  Panel,
  PanelBody,
  PanelHeader,
  SkeletonRows,
  StatusBadge,
  Summary,
  SystemMark,
  type TabItem,
  Tabs,
  Tag,
  useToast,
} from "@dopusk/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { SafeMarkdown } from "../../lib/markdown/SafeMarkdown";
import {
  adminKeys,
  auditListQueryOptions,
  catalogDetailQueryOptions,
  catalogKeys,
  driftListQueryOptions,
  meQueryOptions,
  requestsListQueryOptions,
  useEffectiveSettings,
} from "../../services";
import { isApplyPending } from "../catalog-admin/CatalogAdminShared";
import {
  BlockErrorState,
  LostConnectionBanner,
  NoAccessState,
  NotFoundState,
} from "../shell/StateScreens";
import { DriftTab } from "./DriftTab";
import { HistoryTab } from "./HistoryTab";
import { HoldersTab } from "./HoldersTab";
import { RequestsTab } from "./RequestsTab";
import { ResourceEditTab } from "./ResourceEditTab";
import { ResourceSidebar } from "./ResourceSidebar";

export type ResourceCardTab = "holders" | "requests" | "drift" | "history" | "edit";

export interface ResourceCardViewProps {
  entitlementId: number;
  tab: ResourceCardTab;
  onTabChange: (tab: ResourceCardTab) => void;
}

const MAX_APPLY_POLLS = 30;
const MAX_APPLY_POLL_MS = 2 * 60 * 1000;

export function ResourceCardView({ entitlementId, tab, onTabChange }: ResourceCardViewProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [hasEditErrorBanner, setHasEditErrorBanner] = useState(false);

  const detailPollMetaRef = useRef<{ id: number; startedAt: number; baseCount: number } | null>(
    null,
  );
  const prevApplyRef = useRef<{
    id: number;
    applyState: CatalogDetail["applyState"];
  } | null>(null);

  const meQuery = useQuery(meQueryOptions());
  const detailQuery = useQuery({
    ...catalogDetailQueryOptions(entitlementId),
    refetchInterval: (q) => {
      if (q.state.status === "error") {
        detailPollMetaRef.current = null;
        return false;
      }
      const data = q.state.data;
      if (!data || data.retired || !isApplyPending(data.applyState)) {
        detailPollMetaRef.current = null;
        return false;
      }
      if (!detailPollMetaRef.current || detailPollMetaRef.current.id !== entitlementId) {
        detailPollMetaRef.current = {
          id: entitlementId,
          startedAt: Date.now(),
          baseCount: q.state.dataUpdateCount,
        };
      }
      const polls = Math.max(0, q.state.dataUpdateCount - detailPollMetaRef.current.baseCount);
      if (
        polls >= MAX_APPLY_POLLS ||
        Date.now() - detailPollMetaRef.current.startedAt >= MAX_APPLY_POLL_MS
      ) {
        return false;
      }
      return polls <= 1 ? 2000 : 5000;
    },
  });
  const effectiveSettingsQuery = useEffectiveSettings();

  const me = meQuery.data;
  const detail = detailQuery.data;

  useEffect(() => {
    if (!detail) {
      prevApplyRef.current = null;
      return;
    }
    const prev = prevApplyRef.current;
    if (prev && prev.id === detail.id && isApplyPending(prev.applyState)) {
      if (detail.applyState === "applied") {
        toast.showSuccess(t("catalogAdmin.toast.applied"));
        void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
        void queryClient.invalidateQueries({ queryKey: catalogKeys.adminDetail(entitlementId) });
        void queryClient.invalidateQueries({
          queryKey: adminKeys.audit({ objectType: "entitlement", objectId: entitlementId }),
        });
      } else if (detail.applyState === "failed") {
        void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
        void queryClient.invalidateQueries({ queryKey: catalogKeys.adminDetail(entitlementId) });
        void queryClient.invalidateQueries({
          queryKey: adminKeys.audit({ objectType: "entitlement", objectId: entitlementId }),
        });
      }
    }
    prevApplyRef.current = { id: detail.id, applyState: detail.applyState };
  }, [detail, entitlementId, queryClient, t, toast]);

  const isAdmin = me?.role === "admin";
  const isOwner = Boolean(
    me &&
      (me.owns.includes(entitlementId) ||
        detail?.owners.some((owner) => owner.id === me.person.id)),
  );
  const isOwnerOrAdmin = Boolean(isAdmin || isOwner);

  const requestsCountQuery = useQuery({
    ...requestsListQueryOptions({ entitlement: entitlementId, status: "pending", scope: "all" }),
    enabled: Boolean(isAdmin && detail),
  });
  const driftCountQuery = useQuery({
    ...driftListQueryOptions({ entitlement: entitlementId, open: true }),
    enabled: Boolean(isAdmin && detail),
  });
  const auditCountQuery = useQuery({
    ...auditListQueryOptions({ objectType: "entitlement", objectId: entitlementId }),
    enabled: Boolean(isAdmin && detail),
  });

  if (detailQuery.error instanceof ApiError && detailQuery.error.is("not_found")) {
    return <NotFoundState />;
  }

  if (detailQuery.error instanceof ApiError && detailQuery.error.is("forbidden")) {
    return (
      <NoAccessState
        requiredAccess="authenticated"
        description={getErrorDisplay(detailQuery.error, locale).description}
      />
    );
  }

  if (detailQuery.isLoading && !detail) {
    return (
      <div className="stack">
        <PageHead title="…" />
        <div className="cols">
          <Panel>
            <SkeletonRows rows={5} />
          </Panel>
          <aside className="stack">
            <Panel>
              <SkeletonRows rows={4} />
            </Panel>
          </aside>
        </div>
      </div>
    );
  }

  if (detailQuery.isError && !detail) {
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
    return <NotFoundState />;
  }

  const allowedTabs: ResourceCardTab[] = ["holders"];
  if (isAdmin) {
    allowedTabs.push("requests", "drift", "history", "edit");
  } else if (isOwner) {
    allowedTabs.push("drift");
  }

  const activeTab: ResourceCardTab = allowedTabs.includes(tab) ? tab : "holders";

  const tabItems: TabItem<ResourceCardTab>[] = [
    {
      value: "holders",
      label: t("resourceCard.tabs.holders"),
      count: detail.holdersVisible ? detail.holdersCount : undefined,
    },
  ];
  if (isAdmin) {
    tabItems.push({
      value: "requests",
      label: t("resourceCard.tabs.requests"),
      count:
        requestsCountQuery.data && !requestsCountQuery.data.nextCursor
          ? requestsCountQuery.data.items.length
          : undefined,
    });
  }
  if (isOwnerOrAdmin) {
    tabItems.push({
      value: "drift",
      label: t("resourceCard.tabs.drift"),
      count:
        isAdmin && driftCountQuery.data && !driftCountQuery.data.nextCursor
          ? driftCountQuery.data.items.length
          : undefined,
    });
  }
  if (isAdmin) {
    tabItems.push(
      {
        value: "history",
        label: t("resourceCard.tabs.history"),
        count:
          auditCountQuery.data && !auditCountQuery.data.nextCursor
            ? auditCountQuery.data.items.length
            : undefined,
      },
      {
        value: "edit",
        label: t("resourceCard.tabs.edit"),
      },
    );
  }

  const showSummary = detail.holdersVisible && detail.holdersCount > 0;
  const showDraftBanner = Boolean(detail.draft && !detail.retired);
  const showRetiredBanner = Boolean(detail.retired);

  const renderPrimaryAction = () => {
    if (activeTab === "edit" || detail.retired || detail.draft || !detail.isRequestable) {
      return undefined;
    }
    if (detail.mine) {
      return (
        <Link to={"/" as "/"} className="btn s">
          {t("resourceCard.action.alreadyGranted")}
        </Link>
      );
    }
    if (detail.pendingItemId) {
      return (
        <Link to={"/requests" as "/"} className="btn s">
          {t("resourceCard.action.pending")}
        </Link>
      );
    }
    return (
      <Link to={"/catalog" as "/"} className="btn p">
        {t("resourceCard.action.request")}
      </Link>
    );
  };

  return (
    <div className="stack">
      <PageHead
        crumbs={
          <>
            <Link to={"/catalog" as "/"}>{t("nav.catalog")}</Link>
            <span aria-hidden="true">/</span>
            <span className="mono">{detail.code}</span>
          </>
        }
        title={
          <span className="ph-ttl">
            <SystemMark
              name={detail.system.name}
              code={detail.system.code}
              mark={detail.system.mark}
              iconAt={detail.system.iconAt}
              size={32}
            />
            <span>{detail.name}</span>
          </span>
        }
        lead={detail.description}
        who={
          <>
            <span>{detail.system.name}</span>
            <span aria-hidden="true">·</span>
            <span className="mono">{detail.code}</span>
            {detail.draft ? (
              <Tag tone="warn">{t("catalogAdmin.state.draft")}</Tag>
            ) : detail.retired ? (
              <StatusBadge
                label={
                  detail.retiredAt
                    ? t("catalogAdmin.state.retired", {
                        date: formatDate(detail.retiredAt, locale, "shortMonth"),
                      })
                    : t("catalogAdmin.state.retiredNoDate")
                }
                tone="muted"
                shape="circle"
              />
            ) : detail.approvalClass === "privileged" ? (
              <Tag>{t("common.privileged")}</Tag>
            ) : null}
          </>
        }
        summary={
          showSummary ? (
            <Summary
              figure={detail.holdersCount}
              unit={selectPlural(detail.holdersCount, locale, {
                one: t("resourceCard.summary.holdersUnitOne"),
                few: t("resourceCard.summary.holdersUnitFew"),
                other: t("resourceCard.summary.holdersUnitOther"),
              })}
              ariaLabel={t("resourceCard.summary.holdersAria")}
            />
          ) : undefined
        }
        actions={renderPrimaryAction()}
        tabs={
          tabItems.length > 1 ? (
            <Tabs
              ariaLabel={t("resourceCard.tabs.aria")}
              value={activeTab}
              onValueChange={onTabChange}
              items={tabItems}
            />
          ) : undefined
        }
      />

      {detailQuery.isError && detail ? (
        <LostConnectionBanner
          lastDataAt={detailQuery.dataUpdatedAt}
          onRetry={() => void detailQuery.refetch()}
        />
      ) : activeTab === "edit" && hasEditErrorBanner ? null : showDraftBanner ? (
        <Banner
          tone="warn"
          action={
            isAdmin && activeTab !== "edit" ? (
              <Button variant="tertiary" size="sm" onClick={() => onTabChange("edit")}>
                {t("resourceCard.tabs.edit")}
              </Button>
            ) : undefined
          }
        >
          {t("resourceCard.draftHint")}
        </Banner>
      ) : showRetiredBanner ? (
        <Banner tone="warn">
          {detail.retiredAt
            ? t("resourceCard.retiredBanner", {
                date: formatDate(detail.retiredAt, locale, "short"),
              })
            : t("resourceCard.retiredBannerNoDate")}
        </Banner>
      ) : null}

      <div className="cols">
        <div className="stack">
          {activeTab !== "edit" && (detail.details?.trim() || isAdmin) ? (
            <Panel>
              <PanelHeader title={t("resourceCard.details.title")} />
              <PanelBody pad>
                {detail.details?.trim() ? (
                  <SafeMarkdown text={detail.details} />
                ) : (
                  <Button variant="tertiary" size="sm" onClick={() => onTabChange("edit")}>
                    {t("resourceCard.details.add")}
                  </Button>
                )}
              </PanelBody>
            </Panel>
          ) : null}
          {activeTab === "holders" ? (
            <HoldersTab
              detail={detail}
              canRevoke={isOwnerOrAdmin}
              canRetryRevoke={isAdmin}
              accessVisibility={effectiveSettingsQuery.data?.accessVisibility}
            />
          ) : null}

          {activeTab === "requests" && isAdmin ? <RequestsTab entitlementId={detail.id} /> : null}

          {activeTab === "drift" && isOwnerOrAdmin ? (
            <DriftTab entitlementId={detail.id} isAdmin={isAdmin} />
          ) : null}

          {activeTab === "history" && isAdmin ? <HistoryTab entitlementId={detail.id} /> : null}

          {activeTab === "edit" && isAdmin ? (
            <ResourceEditTab
              entitlementId={detail.id}
              onCancel={() => onTabChange("holders")}
              suppressErrorBanner={Boolean(detailQuery.isError && detail)}
              onErrorBannerChange={setHasEditErrorBanner}
            />
          ) : null}
        </div>

        <ResourceSidebar
          key={detail.id}
          detail={detail}
          isOwnerOrAdmin={isOwnerOrAdmin}
          isAdmin={isAdmin}
          showLifecycle={activeTab === "edit"}
        />
      </div>
    </div>
  );
}
