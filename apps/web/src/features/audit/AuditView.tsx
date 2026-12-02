import type { AuditEvent } from "@dopusk/contract";
import { formatDateTime, selectPlural } from "@dopusk/i18n";
import {
  Avatar,
  Button,
  ChevronDownIcon,
  EmptyState,
  PageHead,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  SkeletonRows,
  Tag,
} from "@dopusk/ui";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { Fragment, useEffect, useMemo, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { auditListQueryOptions, meQueryOptions } from "../../services";
import { BlockErrorState, LostConnectionBanner, NoAccessState } from "../shell/StateScreens";
import { AuditExpandedDetails } from "./AuditExpandedDetails";
import { AuditFilterForm } from "./AuditFilterForm";
import {
  AUDIT_PAGE_LIMIT,
  type AuditSearch,
  buildAuditQueryParams,
  formatAuditRowBriefDetails,
  hasNonPeriodAuditFilters,
  mergeAuditPages,
  resolveAuditActionLabel,
  resolveAuditObjectDisplay,
  resolveAuditObjectLink,
  resolveEffectivePeriod,
} from "./auditFormat";

const auditTableFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof auditTableFeatures, AuditEvent>();

export interface AuditViewProps {
  search: AuditSearch;
  onSearchChange: (next: AuditSearch, options?: { replace?: boolean }) => void;
  onReset: () => void;
}

export function AuditView({ search, onSearchChange, onReset }: AuditViewProps) {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const meQuery = useQuery(meQueryOptions());
  const isAdmin = meQuery.data?.role === "admin";

  const [anchorHourMs] = useState(() => Math.floor(Date.now() / 3_600_000) * 3_600_000);
  const baseQuery = useMemo(
    () => buildAuditQueryParams(search, anchorHourMs),
    [search, anchorHourMs],
  );
  const baseQueryKey = useMemo(() => JSON.stringify(baseQuery), [baseQuery]);
  const baseQueryOptions = useMemo(() => auditListQueryOptions(baseQuery), [baseQuery]);

  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  // Reset expanded rows whenever the active filter query changes.
  useEffect(() => {
    void baseQueryKey;
    setExpandedIds({});
  }, [baseQueryKey]);

  const auditQuery = useInfiniteQuery({
    queryKey: [...baseQueryOptions.queryKey, "infinite"] as const,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const opts = pageParam
        ? auditListQueryOptions({ ...baseQuery, cursor: pageParam })
        : baseQueryOptions;
      if (typeof opts.queryFn !== "function") {
        throw new Error("auditListQueryOptions.queryFn is unavailable");
      }
      return opts.queryFn({
        queryKey: opts.queryKey,
        client: queryClient,
        meta: undefined,
        signal,
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: isAdmin,
    placeholderData: keepPreviousData,
  });

  const events = useMemo(() => {
    if (!auditQuery.data) return [];
    return mergeAuditPages(auditQuery.data.pages);
  }, [auditQuery.data]);

  const canLoadMore = !auditQuery.isPlaceholderData && Boolean(auditQuery.hasNextPage);
  const isRefreshing =
    auditQuery.isFetching && !auditQuery.isLoading && !auditQuery.isFetchingNextPage;

  const toggleExpanded = (id: number) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const columns = [
    columnHelper.display({
      id: "time",
      header: () => t("audit.col.time"),
      cell: ({ row }) => (
        <span className="sm mu mono">{formatDateTime(row.original.occurredAt, locale)}</span>
      ),
    }),
    columnHelper.display({
      id: "actor",
      header: () => t("audit.col.actor"),
      cell: ({ row }) => {
        const event = row.original;
        if (event.actorKind === "system") {
          return <span className="mu">{t("audit.actor.automatically")}</span>;
        }
        if (event.actorKind === "agent") {
          return (
            <div className="row" style={{ gap: 8, minWidth: 0 }}>
              <Avatar seed={event.actorLogin} kind="service" size={24} />
              <span className="mono cut" title={event.actorLogin}>
                {event.actorLogin}
              </span>
              <Tag>{t("audit.actor.agent")}</Tag>
            </div>
          );
        }
        return (
          <div className="row" style={{ gap: 8, minWidth: 0 }}>
            <Avatar seed={event.actorLogin} kind="person" size={24} />
            <span className="mono cut" title={event.actorLogin}>
              {event.actorLogin}
            </span>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "action",
      header: () => t("audit.col.action"),
      cell: ({ row }) => (
        <span className="b whitespace-nowrap">
          {resolveAuditActionLabel(row.original.action, t)}
        </span>
      ),
    }),
    columnHelper.display({
      id: "object",
      header: () => t("audit.col.object"),
      cell: ({ row }) => {
        const event = row.original;
        const display = resolveAuditObjectDisplay(event, t);
        const href = resolveAuditObjectLink(event);
        return (
          <div className="col" style={{ minWidth: 0 }}>
            {href ? (
              <Link to={href as "/"} className="cut" title={display.title}>
                {display.title}
              </Link>
            ) : (
              <span className="cut" title={display.title}>
                {display.title}
              </span>
            )}
            {display.subtitle ? (
              <span className="sm mu cut" title={display.subtitle}>
                {display.subtitle}
              </span>
            ) : null}
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "details",
      header: () => t("audit.col.details"),
      // Contained text does not widen the cell; the cell takes the width left over by the other columns.
      cell: ({ row }) => {
        const brief = formatAuditRowBriefDetails(row.original, locale, t);
        return (
          <div className="col" style={{ minWidth: 0 }}>
            <span className="sm mu cut contain-inline-size" title={brief || undefined}>
              {brief || "—"}
            </span>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "expand",
      header: () => t("audit.col.expand"),
      cell: ({ row }) => {
        const isExpanded = Boolean(expandedIds[row.original.id]);
        return (
          <span>
            <Button
              variant="tertiary"
              size="sm"
              iconOnly
              aria-expanded={isExpanded}
              aria-label={isExpanded ? t("audit.collapseAria") : t("audit.expandAria")}
              onClick={() => toggleExpanded(row.original.id)}
            >
              <span
                style={{
                  display: "inline-flex",
                  transform: isExpanded ? "rotate(180deg)" : undefined,
                }}
              >
                <ChevronDownIcon />
              </span>
            </Button>
          </span>
        );
      },
    }),
  ];

  const table = useTable({
    features: auditTableFeatures,
    columns,
    data: events,
    getRowId: (row) => String(row.id),
  });

  if (meQuery.data && !isAdmin) {
    return <NoAccessState requiredAccess="admin" />;
  }

  if (auditQuery.error instanceof ApiError && auditQuery.error.is("forbidden")) {
    return (
      <NoAccessState
        requiredAccess="admin"
        description={getErrorDisplay(auditQuery.error, locale).description}
      />
    );
  }

  const hasNonPeriodFilters = hasNonPeriodAuditFilters(search);
  const effectivePeriod = resolveEffectivePeriod(search);
  const showFilteredEmpty = hasNonPeriodFilters || effectivePeriod !== "all";

  const countLead = (() => {
    if (auditQuery.isLoading || (auditQuery.isError && !auditQuery.data)) {
      return t("audit.readOnlyNote");
    }
    if (events.length === 0) {
      return showFilteredEmpty ? t("audit.leadEmpty") : t("audit.readOnlyNote");
    }
    if (search.correlationId) {
      return selectPlural(events.length, locale, {
        one: t("audit.leadRelatedOne", { count: events.length }),
        few: t("audit.leadRelatedFew", { count: events.length }),
        other: t("audit.leadRelatedOther", { count: events.length }),
      });
    }
    if (canLoadMore) {
      return t("audit.leadMore", { count: events.length });
    }
    return selectPlural(events.length, locale, {
      one: t("audit.leadCountOne", { count: events.length }),
      few: t("audit.leadCountFew", { count: events.length }),
      other: t("audit.leadCountOther", { count: events.length }),
    });
  })();

  return (
    <div className="stack">
      <PageHead title={t("audit.title")} lead={countLead} />

      {auditQuery.isError && auditQuery.data ? (
        <LostConnectionBanner
          lastDataAt={auditQuery.dataUpdatedAt}
          onRetry={() =>
            void (auditQuery.isFetchNextPageError
              ? auditQuery.fetchNextPage()
              : auditQuery.refetch())
          }
        />
      ) : null}

      <Panel>
        <PanelHeader tools>
          <AuditFilterForm
            search={search}
            loadedCount={events.length}
            isLoading={auditQuery.isLoading}
            onSearchChange={onSearchChange}
            onReset={onReset}
          />
          {isRefreshing ? <span className="sm mu">{t("audit.refreshing")}</span> : null}
        </PanelHeader>

        <PanelBody>
          {auditQuery.isLoading ? (
            <SkeletonRows rows={6} />
          ) : auditQuery.isError && !auditQuery.data ? (
            <BlockErrorState
              title={t("audit.errorTitle")}
              description={getErrorDisplay(auditQuery.error, locale).description}
              onRetry={() => void auditQuery.refetch()}
            />
          ) : events.length === 0 ? (
            showFilteredEmpty ? (
              <EmptyState
                art="search"
                title={t("audit.emptyFilteredTitle")}
                description={t("audit.emptyFilteredBody")}
                action={
                  hasNonPeriodFilters ? (
                    <Button variant="secondary" size="sm" onClick={onReset}>
                      {t("common.resetFilters")}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onSearchChange({ period: "all" })}
                    >
                      {t("audit.filter.periodAll")}
                    </Button>
                  )
                }
              />
            ) : (
              <EmptyState
                art="empty"
                title={t("audit.emptyTitle")}
                description={t("audit.emptyBody")}
              />
            )
          ) : (
            <table className="tbl">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        className={header.column.id === "expand" ? "num" : undefined}
                      >
                        {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getCoreRowModel().rows.map((row) => {
                  const isExpanded = Boolean(expandedIds[row.original.id]);
                  return (
                    <Fragment key={row.id}>
                      <tr>
                        {row.getAllCells().map((cell) => (
                          <td
                            key={cell.id}
                            className={
                              cell.column.id === "expand"
                                ? "act"
                                : cell.column.id === "details"
                                  ? "w-full"
                                  : undefined
                            }
                          >
                            <table.FlexRender cell={cell} />
                          </td>
                        ))}
                      </tr>
                      {isExpanded ? (
                        <tr style={{ borderTopWidth: 0 }}>
                          <td
                            colSpan={columns.length}
                            style={{ paddingTop: 0, paddingBottom: 16, borderTopWidth: 0 }}
                          >
                            <AuditExpandedDetails
                              event={row.original}
                              onShowRelated={(correlationId) => {
                                onSearchChange({
                                  correlationId,
                                  period: "all",
                                });
                              }}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </PanelBody>

        {events.length > 0 ? (
          <PanelFooter
            count={t("audit.footerCount", { count: events.length })}
            note={
              auditQuery.isFetchNextPageError ? (
                <span className="err-tx">
                  {getErrorDisplay(auditQuery.error, locale).description}
                </span>
              ) : (
                t("audit.readOnlyNote")
              )
            }
            actions={
              canLoadMore ? (
                <Button
                  variant="secondary"
                  size="sm"
                  busy={auditQuery.isFetchingNextPage}
                  busyLabel={t("audit.loadingMore")}
                  onClick={() => {
                    void auditQuery.fetchNextPage();
                  }}
                >
                  {auditQuery.isFetchNextPageError
                    ? t("common.retry")
                    : t("audit.showMore", { count: AUDIT_PAGE_LIMIT })}
                </Button>
              ) : undefined
            }
          />
        ) : null}
      </Panel>
    </div>
  );
}
