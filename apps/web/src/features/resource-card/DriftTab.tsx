import type { DriftItem } from "@dopusk/contract";
import { formatDateTime, getReasonText } from "@dopusk/i18n";
import {
  Avatar,
  EmptyState,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  SkeletonRows,
  StatusBadge,
  Tag,
} from "@dopusk/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useMemo } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { driftListQueryOptions } from "../../services";
import { getNextRunText, getObjectDriftText } from "../drift/driftHelpers";
import { BlockErrorState } from "../shell/StateScreens";

export interface DriftTabProps {
  entitlementId: number;
  isAdmin: boolean;
}

const driftTableFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof driftTableFeatures, DriftItem>();

export function DriftTab({ entitlementId, isAdmin }: DriftTabProps) {
  const { t, locale } = useI18n();
  const driftQuery = useQuery({
    ...driftListQueryOptions({ entitlement: entitlementId, open: true }),
    enabled: isAdmin,
  });

  const items = useMemo(
    () =>
      [...(driftQuery.data?.items ?? [])].sort(
        (a, b) => Number(b.kind === "object") - Number(a.kind === "object"),
      ),
    [driftQuery.data?.items],
  );

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: "kind",
        header: () => t("resourceCard.drift.colKind"),
        cell: ({ row }) => {
          const item = row.original;
          return (
            <StatusBadge
              label={getReasonText(locale, "drift", item.kind)}
              tone="warn"
              shape="clock"
            />
          );
        },
      }),
      columnHelper.display({
        id: "person",
        header: () => t("resourceCard.drift.colPerson"),
        cell: ({ row }) => {
          const { person, account, kind } = row.original;
          if (kind === "object") return null;
          if (person) {
            return (
              <div className="row" style={{ gap: 8 }}>
                <Avatar seed={person.login} size={24} />
                <div className="col" style={{ minWidth: 0 }}>
                  <Link
                    to={`/people/${person.id}` as "/"}
                    className="b cut"
                    title={person.fullName}
                  >
                    {person.fullName}
                  </Link>
                  <span className="sm mu mono cut" title={person.login}>
                    {person.login}
                  </span>
                </div>
              </div>
            );
          }
          const accountLabel = account?.login ?? account?.externalId ?? "";
          return (
            <div className="col" style={{ gap: 4 }}>
              <span className="mono cut" title={accountLabel || undefined}>
                {accountLabel}
              </span>
              <div>
                <Tag tone="warn">{t("resourceCard.drift.unlinkedAccount")}</Tag>
              </div>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "details",
        header: () => t("resourceCard.drift.colDetails"),
        cell: ({ row }) => {
          const item = row.original;
          if (item.kind === "object") {
            const details = getObjectDriftText(item, locale);
            return (
              <div className="col">
                {details ? <span className="sm">{details}</span> : null}
                {item.lastError ? (
                  <span className="sm err-tx">
                    {getReasonText(locale, "connector", item.lastError)}
                  </span>
                ) : item.effectiveMode === "enforce" ? (
                  <span className="sm mu">{getNextRunText(item.kind, locale)}</span>
                ) : null}
              </div>
            );
          }
          if (item.level) {
            return (
              <span className="sm">
                {getReasonText(locale, "drift", "level_differs", {
                  actual: item.level.actual,
                  expected: item.level.expected,
                })}
              </span>
            );
          }
          if (item.lastError) {
            return (
              <span className="sm err-tx">
                {getReasonText(locale, "connector", item.lastError)}
              </span>
            );
          }
          if (item.effectiveMode === "enforce") {
            return <span className="sm mu">{getNextRunText(item.kind, locale)}</span>;
          }
          return <span className="sm mu">—</span>;
        },
      }),
      columnHelper.display({
        id: "detected",
        header: () => t("resourceCard.drift.colDetected"),
        cell: ({ row }) => (
          <span className="mono">{formatDateTime(row.original.detectedAt, locale)}</span>
        ),
      }),
    ],
    [locale, t],
  );

  const table = useTable({
    features: driftTableFeatures,
    columns,
    data: items,
    getRowId: (row) => String(row.id),
  });

  const isForbidden = driftQuery.error instanceof ApiError && driftQuery.error.is("forbidden");

  return (
    <Panel>
      <PanelHeader
        title={t("resourceCard.drift.title")}
        subtitle={isAdmin && driftQuery.data ? String(items.length) : undefined}
        actions={
          isAdmin ? (
            <Link to={"/drift" as "/"} className="btn s">
              {t("resourceCard.action.openDrift")}
            </Link>
          ) : undefined
        }
      />
      <PanelBody>
        {!isAdmin || isForbidden ? (
          <EmptyState variant="inline" title={t("resourceCard.drift.ownersCaption")} />
        ) : driftQuery.isLoading ? (
          <SkeletonRows rows={3} />
        ) : driftQuery.isError ? (
          <BlockErrorState
            description={getErrorDisplay(driftQuery.error, locale).description}
            onRetry={() => void driftQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState variant="inline" title={t("resourceCard.drift.empty")} />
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
                    <td key={cell.id}>
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </PanelBody>
      {isAdmin && items.length > 0 ? (
        <PanelFooter count={t("catalogAdmin.footerCount", { count: items.length })} />
      ) : null}
    </Panel>
  );
}
