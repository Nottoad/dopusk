import type {
  AccessVisibility,
  CatalogDetail,
  EntitlementHolder,
  GrantOrigin,
} from "@dopusk/contract";
import { formatDate, formatRelativeTime, formatUnitDays } from "@dopusk/i18n";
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
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { entitlementHoldersQueryOptions } from "../../services";
import {
  computeDaysLeft,
  computeTotalDays,
  utcCalendarDateForFormat,
} from "../my-access/grantDates";
import { BlockErrorState } from "../shell/StateScreens";
import { RevokeHolderDialog } from "./RevokeHolderDialog";

export interface HoldersTabProps {
  detail: CatalogDetail;
  canRevoke: boolean;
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

export function HoldersTab({ detail, canRevoke, accessVisibility }: HoldersTabProps) {
  const { t, locale } = useI18n();
  const [revokeTarget, setRevokeTarget] = useState<EntitlementHolder | null>(null);

  const holdersQuery = useQuery({
    ...entitlementHoldersQueryOptions(detail.id),
    enabled: detail.holdersVisible,
  });

  const referenceTimeMs = holdersQuery.dataUpdatedAt || Date.now();
  const items = holdersQuery.data?.items ?? [];

  const columns = useMemo(() => {
    const baseCols = [
      columnHelper.display({
        id: "person",
        header: () => t("resourceCard.holders.colPerson"),
        cell: ({ row }) => {
          const { person } = row.original;
          return (
            <div className="row" style={{ gap: 12 }}>
              <Avatar seed={person.login} kind={getAvatarKind(person.kind)} size={32} />
              <div className="col" style={{ minWidth: 0 }}>
                <Link to={`/people/${person.id}` as "/"} className="b cut" title={person.fullName}>
                  {person.fullName}
                </Link>
                <span className="sm mu mono cut" title={person.login}>
                  {person.login}
                </span>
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
            <TermBar
              dateLabel={formatDate(expiresDate, locale, "short")}
              remainingLabel={remainingLabel}
              ratio={ratio}
              tone={tone}
            />
          );
        },
      }),
      columnHelper.display({
        id: "status",
        header: () => t("resourceCard.holders.colStatus"),
        cell: ({ row }) => {
          const status = row.original.status;
          if (status === "pending") {
            return <StatusBadge label={t("status.granting")} tone="now" shape="progress" />;
          }
          if (status === "revoking") {
            return <StatusBadge label={t("status.revoking")} tone="warn" shape="progress" />;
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

    if (canRevoke) {
      baseCols.push(
        columnHelper.display({
          id: "actions",
          header: () => t("resourceCard.holders.colActions"),
          cell: ({ row }) => {
            const holder = row.original;
            if (holder.status !== "active") {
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
  }, [canRevoke, locale, referenceTimeMs, t]);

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

  return (
    <>
      <Panel>
        <PanelHeader
          title={t("resourceCard.holders.title")}
          subtitle={detail.holdersVisible && holdersQuery.data ? String(items.length) : undefined}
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
          ) : holdersQuery.isError ? (
            <BlockErrorState
              description={getErrorDisplay(holdersQuery.error, locale).description}
              onRetry={() => void holdersQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState variant="inline" title={t("resourceCard.holders.empty")} />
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
                {table.getCoreRowModel().rows.map((row) => (
                  <tr key={row.id}>
                    {row.getAllCells().map((cell) => (
                      <td
                        key={cell.id}
                        className={cell.column.id === "actions" ? "act" : undefined}
                      >
                        <table.FlexRender cell={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </PanelBody>
        {!isVisibilityForbidden && items.length > 0 ? (
          <PanelFooter count={t("catalogAdmin.footerCount", { count: items.length })} />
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
