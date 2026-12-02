import type {
  AccessVisibility,
  CatalogDetail,
  EntitlementHolder,
  GrantOrigin,
} from "@dopusk/contract";
import { formatDate, formatRelativeTime, formatUnitDays, getReasonText } from "@dopusk/i18n";
import {
  Avatar,
  Button,
  EmptyState,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  SkeletonRows,
  StatusBadge,
  TermBar,
} from "@dopusk/ui";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { entitlementHoldersQueryOptions } from "../../services";
import { ShowMoreButton } from "../lists/ShowMoreButton";
import { TableMeta } from "../lists/TableMeta";
import { useInfiniteList } from "../lists/useInfiniteList";
import "../lists/row-link.css";
import {
  computeDaysLeft,
  computeTotalDays,
  utcCalendarDateForFormat,
} from "../my-access/grantDates";
import { BlockErrorState } from "../shell/StateScreens";
import { RetryRevokeButton } from "./RetryRevokeButton";
import { RevokeHolderDialog } from "./RevokeHolderDialog";

export interface HoldersTabProps {
  detail: CatalogDetail;
  canRevoke: boolean;
  canRetryRevoke: boolean;
  accessVisibility?: AccessVisibility;
}

const holdersTableFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof holdersTableFeatures, EntitlementHolder>();

function getAvatarKind(
  kind: EntitlementHolder["person"]["kind"],
): "person" | "service" | "external" {
  if (kind === "service") return "service";
  if (kind === "guest") return "external";
  return "person";
}

function getOriginLabelKey(origin: GrantOrigin) {
  switch (origin) {
    case "import":
      return "resourceCard.origin.import" as const;
    case "bootstrap":
      return "resourceCard.origin.bootstrap" as const;
    default:
      return "resourceCard.origin.request" as const;
  }
}

export function HoldersTab({
  detail,
  canRevoke,
  canRetryRevoke,
  accessVisibility,
}: HoldersTabProps) {
  const { t, locale } = useI18n();
  const [revokeTarget, setRevokeTarget] = useState<EntitlementHolder | null>(null);
  const getHolderKey = useCallback((holder: EntitlementHolder) => holder.grantId, []);

  const {
    query: holdersQuery,
    items,
    canLoadMore,
  } = useInfiniteList({
    getOptions: (cursor) =>
      entitlementHoldersQueryOptions(detail.id, cursor ? { cursor } : undefined),
    getItemKey: getHolderKey,
    enabled: detail.holdersVisible,
  });

  const referenceTimeMs = holdersQuery.dataUpdatedAt || Date.now();

  const columns = useMemo(() => {
    const baseCols = [
      columnHelper.display({
        id: "person",
        header: () => t("audit.detail.holder"),
        cell: ({ row }) => {
          const { person } = row.original;
          return (
            <div className="cell-cut">
              <div className="row" style={{ gap: 12, minWidth: 0 }}>
                <Avatar seed={person.login} kind={getAvatarKind(person.kind)} size={32} />
                <div className="col flex-1 min-w-0">
                  <Link
                    to={`/people/${person.id}` as "/"}
                    className="b cut row-link"
                    title={person.fullName}
                  >
                    {person.fullName}
                  </Link>
                  <span className="sm mu mono cut" title={person.login}>
                    {person.login}
                  </span>
                </div>
              </div>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "origin",
        header: () => t("resourceCard.holders.colOrigin"),
        cell: ({ row }) => <span>{t(getOriginLabelKey(row.original.origin))}</span>,
      }),
      columnHelper.display({
        id: "granted",
        header: () => t("resourceCard.holders.colGranted"),
        cell: ({ row }) => {
          const dateVal =
            utcCalendarDateForFormat(row.original.validFrom) ?? row.original.validFrom;
          return <span className="mono">{formatDate(dateVal, locale, "short")}</span>;
        },
      }),
      columnHelper.display({
        id: "expires",
        header: () => t("resourceCard.holders.colExpires"),
        cell: ({ row }) => {
          const holder = row.original;
          if (!holder.expiresAt) {
            return <span className="mu">{t("common.noExpiry")}</span>;
          }
          const daysLeft = computeDaysLeft(holder.expiresAt, referenceTimeMs);
          const totalDays = computeTotalDays(holder.validFrom, holder.expiresAt);
          const ratio = daysLeft < 0 ? 0 : daysLeft / totalDays;
          const tone = daysLeft < 0 ? "err" : daysLeft < 14 ? "warn" : "default";
          const remainingText =
            daysLeft < 0
              ? t("myAccess.remaining.expired")
              : daysLeft === 0
                ? t("myAccess.remaining.todayUntil")
                : formatRelativeTime(daysLeft, "day", locale);
          const remainingLabel = t("myAccess.remaining.ofTotal", {
            remaining: remainingText,
            total: formatUnitDays(totalDays, locale),
          });
          const expiresDate = utcCalendarDateForFormat(holder.expiresAt) ?? holder.expiresAt;
          return (
            <div className="col gap-1">
              <TermBar
                dateLabel={formatDate(expiresDate, locale, "short")}
                remainingLabel={remainingLabel}
                ratio={ratio}
                tone={tone}
              />
              {holder.origin === "import" && holder.status === "active" && daysLeft >= 0 ? (
                <span className="sm mu">
                  {t("status.autoRevokeOn", { date: formatDate(expiresDate, locale, "short") })}
                </span>
              ) : null}
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "status",
        header: () => t("resourceCard.holders.colStatus"),
        cell: ({ row }) => {
          const { status, lastRevokeError } = row.original;
          if (status === "pending") {
            return <StatusBadge label={t("status.granting")} tone="now" shape="progress" />;
          }
          if (status === "revoking") {
            return lastRevokeError ? (
              <div className="cell-wrap [&_svg]:shrink-0">
                <StatusBadge
                  label={t("status.notRevoked", {
                    reason: getReasonText(locale, "connector", lastRevokeError),
                  })}
                  tone="err"
                  shape="cross"
                />
              </div>
            ) : (
              <StatusBadge label={t("status.revoking")} tone="now" shape="progress" />
            );
          }
          if (status === "failed") {
            return <StatusBadge label={t("status.notGranted")} tone="err" shape="cross" />;
          }
          if (status === "revoked") {
            return <StatusBadge label={t("status.revoked")} tone="muted" shape="circle" />;
          }
          return <StatusBadge label={t("status.active")} tone="default" shape="check" />;
        },
      }),
    ];

    if (canRevoke || canRetryRevoke) {
      baseCols.push(
        columnHelper.display({
          id: "actions",
          header: () => t("resourceCard.holders.colActions"),
          cell: ({ row }) => {
            const holder = row.original;
            if (canRetryRevoke && holder.status === "revoking") {
              return (
                <RetryRevokeButton
                  grantId={holder.grantId}
                  failed={Boolean(holder.lastRevokeError)}
                />
              );
            }
            if (!canRevoke || holder.status !== "active") {
              return null;
            }
            return (
              <span>
                <Button variant="danger" size="sm" onClick={() => setRevokeTarget(holder)}>
                  {t("resourceCard.action.revoke")}
                </Button>
              </span>
            );
          },
        }),
      );
    }

    return baseCols;
  }, [canRevoke, canRetryRevoke, locale, referenceTimeMs, t]);

  const table = useTable({
    features: holdersTableFeatures,
    columns,
    data: items,
    getRowId: (row) => String(row.grantId),
  });

  const isVisibilityForbidden =
    !detail.holdersVisible ||
    (holdersQuery.error instanceof ApiError && holdersQuery.error.is("forbidden"));

  const visibilityTitle =
    accessVisibility === "admins"
      ? t("resourceCard.holders.hiddenAdmins")
      : t("resourceCard.holders.hiddenOwnersAdmins");

  const columnMeta: Record<string, { label?: string; priorityClass?: string }> = {
    origin: { label: t("resourceCard.holders.colOrigin"), priorityClass: "col-p-low" },
    granted: { label: t("resourceCard.holders.colGranted"), priorityClass: "col-p-low" },
    expires: { label: t("resourceCard.holders.colExpires"), priorityClass: "col-fit" },
    status: { label: t("resourceCard.holders.colStatus"), priorityClass: "col-fit" },
  };

  return (
    <>
      <Panel>
        <PanelHeader
          title={t("resourceCard.holders.title")}
          subtitle={
            detail.holdersVisible && holdersQuery.data ? String(detail.holdersCount) : undefined
          }
        />
        <PanelBody>
          {isVisibilityForbidden ? (
            <EmptyState
              variant="inline"
              title={visibilityTitle}
              description={t("resourceCard.holders.hiddenHint")}
            />
          ) : holdersQuery.isLoading ? (
            <SkeletonRows rows={4} />
          ) : holdersQuery.isError && !holdersQuery.data ? (
            <BlockErrorState
              description={getErrorDisplay(holdersQuery.error, locale).description}
              onRetry={() => void holdersQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState variant="inline" title={t("resourceCard.holders.empty")} />
          ) : (
            <div className="tbl-scroll">
              <table className="tbl">
                <thead>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <th
                          key={header.id}
                          className={
                            header.column.id === "actions"
                              ? "act col-fit"
                              : columnMeta[header.column.id]?.priorityClass
                          }
                        >
                          {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getCoreRowModel().rows.map((row) => (
                    <tr key={row.id}>
                      {row.getAllCells().map((cell) => {
                        const meta = columnMeta[cell.column.id];
                        const cls =
                          cell.column.id === "actions"
                            ? "act col-fit"
                            : meta?.priorityClass
                              ? meta.priorityClass
                              : undefined;
                        return (
                          <td
                            key={cell.id}
                            className={cell.column.id === "person" ? "col-main" : cls}
                            data-label={meta?.label}
                          >
                            <table.FlexRender cell={cell} />
                            {cell.column.id === "person" ? (
                              <TableMeta
                                low={[
                                  t(getOriginLabelKey(row.original.origin)),
                                  t("common.grantedDate", {
                                    date: formatDate(
                                      utcCalendarDateForFormat(row.original.validFrom) ??
                                        row.original.validFrom,
                                      locale,
                                      "short",
                                    ),
                                  }),
                                ]}
                              />
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PanelBody>
        {!isVisibilityForbidden && (items.length > 0 || canLoadMore) ? (
          <PanelFooter
            count={
              canLoadMore
                ? t("myAccess.footerCount", { shown: items.length, total: detail.holdersCount })
                : t("catalogAdmin.footerCount", { count: detail.holdersCount })
            }
            note={
              holdersQuery.isFetchNextPageError ? (
                <span className="err-tx">
                  {getErrorDisplay(holdersQuery.error, locale).description}
                </span>
              ) : undefined
            }
            actions={
              canLoadMore ? (
                <ShowMoreButton
                  hasMore={canLoadMore}
                  isFetchingNextPage={holdersQuery.isFetchingNextPage}
                  isFetchNextPageError={holdersQuery.isFetchNextPageError}
                  onLoadMore={() => void holdersQuery.fetchNextPage()}
                />
              ) : undefined
            }
          />
        ) : null}
      </Panel>

      <RevokeHolderDialog
        entitlementId={detail.id}
        resourceName={detail.name}
        systemName={detail.system.name}
        holder={revokeTarget}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
      />
    </>
  );
}
