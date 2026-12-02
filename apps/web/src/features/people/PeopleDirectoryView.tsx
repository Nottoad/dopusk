import type { PersonDirectoryItem, PersonKind, PersonStatus } from "@dopusk/contract";
import {
  Avatar,
  Button,
  Checkbox,
  EmptyState,
  FilterSelect,
  GroupHeader,
  PageHead,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  SearchIcon,
  SkeletonRows,
  StatusBadge,
  Summary,
} from "@dopusk/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { Fragment, useCallback, useMemo } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  effectiveSettingsQueryOptions,
  meQueryOptions,
  peopleListQueryOptions,
} from "../../services";
import { formatCountWithMore, ShowMoreButton } from "../lists/ShowMoreButton";
import { useInfiniteList } from "../lists/useInfiniteList";
import { BlockErrorState, LostConnectionBanner, NoAccessState } from "../shell/StateScreens";
import {
  getDirectoryLeadKey,
  getPersonKindLabelKey,
  getPersonStatusBadge,
  mapPersonAvatarKind,
} from "./peopleHelpers";

export type PeopleStatusFilter = "all" | PersonStatus;
export type PeopleKindFilter = "all" | PersonKind;

export interface PeopleDirectoryViewProps {
  queryText: string;
  statusFilter: PeopleStatusFilter;
  kindFilter: PeopleKindFilter;
  showOffboarded: boolean;
  onQueryChange: (nextQuery: string | undefined) => void;
  onStatusChange: (nextStatus: PeopleStatusFilter) => void;
  onKindChange: (nextKind: PeopleKindFilter) => void;
  onShowOffboardedChange: (nextShow: boolean) => void;
  onResetFilters: () => void;
}

const peopleTableFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof peopleTableFeatures, PersonDirectoryItem>();

const STATUS_ORDER: Record<PersonStatus, number> = {
  active: 0,
  pending: 1,
  disabled: 2,
};

export function PeopleDirectoryView({
  queryText,
  statusFilter,
  kindFilter,
  showOffboarded,
  onQueryChange,
  onStatusChange,
  onKindChange,
  onShowOffboardedChange,
  onResetFilters,
}: PeopleDirectoryViewProps) {
  const { t, locale } = useI18n();

  const meQuery = useQuery(meQueryOptions());
  const isAdmin = meQuery.data?.role === "admin";
  const settingsQuery = useQuery(effectiveSettingsQueryOptions());

  const normalizedQuery = queryText.trim();
  const apiStatus = statusFilter === "all" ? undefined : statusFilter;
  const apiKind = kindFilter === "all" ? undefined : kindFilter;

  const getPersonKey = useCallback((person: PersonDirectoryItem) => person.id, []);
  const {
    query: peopleQuery,
    items: loadedPeople,
    canLoadMore,
  } = useInfiniteList({
    getOptions: (cursor) =>
      peopleListQueryOptions({
        q: normalizedQuery || undefined,
        status: apiStatus,
        kind: apiKind,
        cursor,
      }),
    getItemKey: getPersonKey,
  });

  const includeDisabled = showOffboarded || statusFilter === "disabled";
  const hasActiveFilters =
    normalizedQuery.length > 0 || statusFilter !== "all" || kindFilter !== "all" || showOffboarded;

  const visiblePeople = useMemo(() => {
    const filtered = includeDisabled
      ? loadedPeople
      : loadedPeople.filter((person) => person.status !== "disabled");
    return [...filtered].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  }, [loadedPeople, includeDisabled]);

  const statusCounts = useMemo(() => {
    const counts: Record<PersonStatus, number> = {
      active: 0,
      pending: 0,
      disabled: 0,
    };
    for (const person of visiblePeople) {
      counts[person.status] += 1;
    }
    return counts;
  }, [visiblePeople]);

  const nonEmptyStatusGroups = useMemo(() => {
    return (["active", "pending", "disabled"] as const).filter(
      (status) => statusCounts[status] > 0,
    );
  }, [statusCounts]);

  const showGroupHeaders = visiblePeople.length >= 7 && nonEmptyStatusGroups.length > 1;

  const summarySegments = useMemo(() => {
    if (
      !peopleQuery.data ||
      peopleQuery.isPlaceholderData ||
      hasActiveFilters ||
      visiblePeople.length === 0
    ) {
      return null;
    }
    const activePeople = visiblePeople.filter((p) => p.status === "active");
    if (activePeople.length === 0) return null;
    const figure = formatCountWithMore(activePeople.length, canLoadMore, t);
    if (canLoadMore) return { figure, segments: [] };
    const employees = activePeople.filter(
      (p) => p.kind === "employee" || p.kind === "legacy",
    ).length;
    const otherKinds = activePeople.length - employees;
    const segments = [
      ...(employees > 0
        ? [{ tone: "ink" as const, value: employees, label: t("people.summary.employees") }]
        : []),
      ...(otherKinds > 0
        ? [{ tone: "neutral" as const, value: otherKinds, label: t("people.summary.otherKinds") }]
        : []),
    ];
    return {
      figure,
      segments,
    };
  }, [
    peopleQuery.data,
    peopleQuery.isPlaceholderData,
    canLoadMore,
    hasActiveFilters,
    visiblePeople,
    t,
  ]);

  const columns = useMemo(() => {
    const base = [
      columnHelper.display({
        id: "person",
        header: () => t("people.colPerson"),
        cell: ({ row }) => {
          const person = row.original;
          return (
            <div className="row" style={{ gap: 12, minWidth: 0 }}>
              <Avatar
                seed={person.login}
                kind={mapPersonAvatarKind(person.kind)}
                size={32}
                label={person.fullName}
              />
              <Link
                to="/people/$id"
                params={{ id: String(person.id) }}
                className="b cut"
                title={person.fullName}
              >
                {person.fullName}
              </Link>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "login",
        header: () => t("people.colLogin"),
        cell: ({ row }) => (
          <span className="mono cut" title={row.original.login}>
            {row.original.login}
          </span>
        ),
      }),
      columnHelper.display({
        id: "kind",
        header: () => t("people.colType"),
        cell: ({ row }) => <span>{t(getPersonKindLabelKey(row.original.kind))}</span>,
      }),
      columnHelper.display({
        id: "department",
        header: () => t("people.colDepartment"),
        cell: ({ row }) => {
          const { team, title } = row.original;
          if (!team && !title) {
            return <span className="mu">{"\u2014"}</span>;
          }
          const combined = [team, title].filter(Boolean).join(" · ");
          return (
            <span className="cut" title={combined}>
              {combined}
            </span>
          );
        },
      }),
    ];

    if (isAdmin) {
      base.push(
        columnHelper.display({
          id: "email",
          header: () => t("people.colEmail"),
          cell: ({ row }) => {
            const email = row.original.email;
            return email ? (
              <span className="mono cut" title={email}>
                {email}
              </span>
            ) : (
              <span className="mu">{"\u2014"}</span>
            );
          },
        }),
      );
    }

    base.push(
      columnHelper.display({
        id: "status",
        header: () => t("people.colStatus"),
        cell: ({ row }) => {
          const badge = getPersonStatusBadge(row.original.status);
          return <StatusBadge label={t(badge.labelKey)} tone={badge.tone} shape={badge.shape} />;
        },
      }),
    );

    return base;
  }, [isAdmin, t]);

  const table = useTable({
    features: peopleTableFeatures,
    columns,
    data: visiblePeople,
  });

  if (peopleQuery.error instanceof ApiError && peopleQuery.error.is("forbidden")) {
    return (
      <NoAccessState
        requiredAccess="authenticated"
        description={getErrorDisplay(peopleQuery.error, locale).description}
      />
    );
  }

  const groupTitleFor = (status: PersonStatus): string => {
    switch (status) {
      case "active":
        return t("people.groupActive");
      case "pending":
        return t("people.groupPending");
      case "disabled":
        return t("people.groupDisabled");
    }
  };

  const statusOptions = [
    { value: "all" as const, label: t("people.statusAll") },
    { value: "active" as const, label: t("people.statusActive") },
    { value: "pending" as const, label: t("people.statusPending") },
    { value: "disabled" as const, label: t("people.statusDisabled") },
  ];

  const kindOptions = [
    { value: "all" as const, label: t("people.kindAll") },
    { value: "employee" as const, label: t("people.kindEmployee") },
    { value: "guest" as const, label: t("people.kindGuest") },
    { value: "service" as const, label: t("people.kindService") },
    { value: "legacy" as const, label: t("people.kindLegacy") },
  ];

  const coreRows = table.getCoreRowModel().rows;
  const colSpan = columns.length;

  return (
    <div className="stack">
      <PageHead
        title={t("people.title")}
        lead={t(getDirectoryLeadKey(settingsQuery.data))}
        summary={
          summarySegments ? (
            <Summary
              figure={summarySegments.figure}
              unit={t("people.summary.unit")}
              segments={summarySegments.segments}
              ariaLabel={t("people.title")}
            />
          ) : undefined
        }
      />

      {peopleQuery.isError && peopleQuery.data ? (
        <LostConnectionBanner
          lastDataAt={peopleQuery.dataUpdatedAt}
          onRetry={() =>
            void (peopleQuery.isFetchNextPageError
              ? peopleQuery.fetchNextPage()
              : peopleQuery.refetch())
          }
        />
      ) : null}

      <Panel>
        <PanelHeader tools>
          <div className="fld c fld-filter">
            <SearchIcon />
            <input
              type="search"
              value={queryText}
              aria-label={t("people.searchAria")}
              placeholder={t("people.searchPlaceholder")}
              onChange={(e) => onQueryChange(e.target.value || undefined)}
            />
          </div>

          <FilterSelect
            id="people-status-filter"
            ariaLabel={t("people.filterStatusAria")}
            value={statusFilter}
            options={statusOptions}
            onValueChange={onStatusChange}
          />

          <FilterSelect
            id="people-kind-filter"
            ariaLabel={t("people.filterKindAria")}
            value={kindFilter}
            options={kindOptions}
            onValueChange={onKindChange}
          />

          <Checkbox
            id="people-show-offboarded"
            label={t("people.showOffboarded")}
            checked={showOffboarded || statusFilter === "disabled"}
            onCheckedChange={(checked) => {
              onShowOffboardedChange(checked);
              if (!checked && statusFilter === "disabled") {
                onStatusChange("all");
              }
            }}
          />

          <span className="sp" />

          {hasActiveFilters ? (
            <Button variant="tertiary" size="sm" onClick={onResetFilters}>
              {t("common.resetFilters")}
            </Button>
          ) : null}
        </PanelHeader>

        <PanelBody>
          {peopleQuery.isLoading ||
          (peopleQuery.isPlaceholderData && visiblePeople.length === 0) ? (
            <SkeletonRows rows={5} />
          ) : peopleQuery.isError && !peopleQuery.data ? (
            <BlockErrorState
              description={getErrorDisplay(peopleQuery.error, locale).description}
              onRetry={() => void peopleQuery.refetch()}
            />
          ) : visiblePeople.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                art="search"
                title={t("people.searchEmptyTitle")}
                description={t("people.searchEmptyBody")}
                action={
                  <Button variant="secondary" size="sm" onClick={onResetFilters}>
                    {t("common.resetFilters")}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                art="empty"
                title={t("people.emptyTitle")}
                description={t("people.emptyBody")}
              />
            )
          ) : (
            <table className="tbl">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th key={header.id}>
                        {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {coreRows.map((row, idx) => {
                  const prevRow = idx > 0 ? coreRows[idx - 1] : undefined;
                  const startsNewGroup =
                    showGroupHeaders &&
                    (prevRow === undefined || prevRow.original.status !== row.original.status);
                  const status = row.original.status;

                  return (
                    <Fragment key={row.id}>
                      {startsNewGroup ? (
                        <tr className="grp-row">
                          <td colSpan={colSpan}>
                            <GroupHeader
                              title={groupTitleFor(status)}
                              count={statusCounts[status]}
                              first={idx === 0}
                            />
                          </td>
                        </tr>
                      ) : null}
                      <tr>
                        {row.getAllCells().map((cell) => (
                          <td key={cell.id}>
                            <table.FlexRender cell={cell} />
                          </td>
                        ))}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </PanelBody>

        {visiblePeople.length > 0 || canLoadMore ? (
          <PanelFooter
            count={t("people.footerCount", {
              count: formatCountWithMore(visiblePeople.length, canLoadMore, t),
            })}
            note={
              peopleQuery.isFetchNextPageError ? (
                <span className="err-tx">
                  {getErrorDisplay(peopleQuery.error, locale).description}
                </span>
              ) : (
                t("people.footerNote")
              )
            }
            actions={
              canLoadMore ? (
                <ShowMoreButton
                  hasMore={canLoadMore}
                  isFetchingNextPage={peopleQuery.isFetchingNextPage}
                  isFetchNextPageError={peopleQuery.isFetchNextPageError}
                  onLoadMore={() => void peopleQuery.fetchNextPage()}
                />
              ) : undefined
            }
          />
        ) : null}
      </Panel>
    </div>
  );
}
