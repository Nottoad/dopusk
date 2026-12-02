import type {
  ConnectorErrorReason,
  DriftItem,
  ReconcileRun,
  ReconcileSummaryResponse,
} from "@dopusk/contract";
import { formatDateTime, formatNumber, getReasonText, type Locale } from "@dopusk/i18n";
import {
  Avatar,
  Button,
  GroupHeader,
  MoreHorizontalIcon,
  PopoverMenu,
  type PopoverMenuItem,
  StatusBadge,
  SystemMark,
  Tag,
} from "@dopusk/ui";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { Fragment, useMemo } from "react";
import { useI18n } from "../../lib/i18n";
import { InlineTableMeta } from "../lists/InlineTableMeta";
import "../lists/row-link.css";
import {
  getAccountLabel,
  getClosedResolutionText,
  getConnectorActionHint,
  getModeLabelKey,
  shouldShowNextRunLabel,
} from "./driftHelpers";

const GROUP_THRESHOLD = 7;

const driftTableFeatures = tableFeatures({});
const driftColumnHelper = createColumnHelper<typeof driftTableFeatures, DriftItem>();
const runColumnHelper = createColumnHelper<typeof driftTableFeatures, ReconcileRun>();

export interface DriftItemsTableProps {
  mode: "open" | "closed";
  items: readonly DriftItem[];
  summary: ReconcileSummaryResponse | undefined;
  inFlightTasks: Readonly<Record<number, number>>;
  localErrors: Readonly<Record<number, ConnectorErrorReason | null>>;
  groupByKind?: boolean;
  onAccept: (item: DriftItem) => void;
  onEnforce: (item: DriftItem) => void;
  onLink: (item: DriftItem) => void;
}

export function DriftItemsTable({
  mode,
  items,
  summary,
  inFlightTasks,
  localErrors,
  groupByKind = true,
  onAccept,
  onEnforce,
  onLink,
}: DriftItemsTableProps) {
  const { t, locale } = useI18n();

  const columns = useMemo(() => {
    const baseCols = [
      driftColumnHelper.display({
        id: "access",
        header: () => t("drift.col.access"),
        cell: ({ row }) => {
          const item = row.original;
          const subtitle = `${item.entitlement.system.name} · ${item.entitlement.code}`;
          return (
            <div className="cell-cut">
              <div className="row" style={{ gap: 12, minWidth: 0 }}>
                <SystemMark
                  name={item.entitlement.system.name}
                  code={item.entitlement.system.code}
                  mark={item.entitlement.system.mark}
                  iconAt={item.entitlement.system.iconAt}
                  size={32}
                />
                <div className="col flex-1 min-w-0">
                  <Link
                    to="/admin/catalog/$id"
                    params={{ id: String(item.entitlement.id) }}
                    className="b cut row-link"
                    title={item.entitlement.name}
                  >
                    {item.entitlement.name}
                  </Link>
                  <span className="sm mu mono cut" title={subtitle}>
                    {subtitle}
                  </span>
                </div>
              </div>
            </div>
          );
        },
      }),
      driftColumnHelper.display({
        id: "mode",
        header: () => t("drift.col.mode"),
        cell: ({ row }) => {
          const item = row.original;
          const isInProgress = Boolean(inFlightTasks[item.id]);
          const localErr = localErrors[item.id];
          const showNextRun =
            mode === "open" && !localErr && shouldShowNextRunLabel(item, summary, isInProgress);

          return (
            <div className="col" style={{ gap: 4 }}>
              <span>{t(getModeLabelKey(item.effectiveMode))}</span>
              {showNextRun ? (
                <span className="sm mu">
                  {item.kind === "extra"
                    ? getReasonText(locale, "drift", "will_remove")
                    : getReasonText(locale, "drift", "will_grant")}
                </span>
              ) : null}
            </div>
          );
        },
      }),
      driftColumnHelper.display({
        id: "account",
        header: () => t("drift.col.account"),
        cell: ({ row }) => {
          const item = row.original;
          const accountLabel = getAccountLabel(item);
          const accountSub = item.account?.email ?? accountLabel;
          return (
            <div className="cell-cut">
              <div className="col" style={{ minWidth: 0, gap: 4 }}>
                {item.person ? (
                  <div className="row" style={{ gap: 8, minWidth: 0 }}>
                    <Avatar seed={item.person.login} size={24} />
                    <span className="b cut" title={item.person.fullName}>
                      {item.person.fullName}
                    </span>
                  </div>
                ) : (
                  <div>
                    <Tag tone="warn">{t("drift.unlinkedAccount")}</Tag>
                  </div>
                )}
                <span className="sm mu mono cut" title={accountSub}>
                  {accountLabel}
                </span>
                {!item.person && item.kind === "extra" && mode === "open" ? (
                  <span className="sm mu">{t("drift.unlinkedHint")}</span>
                ) : null}
              </div>
            </div>
          );
        },
      }),
      driftColumnHelper.display({
        id: "kind",
        header: () => t("drift.col.kind"),
        cell: ({ row }) => {
          const item = row.original;
          const effectiveError = item.lastError ?? localErrors[item.id] ?? null;
          const actionHint = effectiveError ? getConnectorActionHint(locale, effectiveError) : null;
          const isGroupIssue =
            effectiveError === "group_missing" || effectiveError === "role_missing";

          return (
            <div className="col" style={{ minWidth: 0, gap: 4 }}>
              <span className="b">
                {item.kind === "extra"
                  ? t("drift.kind.extra")
                  : item.level
                    ? t("drift.kind.differentLevel")
                    : t("drift.kind.missing")}
              </span>
              {item.kind === "extra" ? (
                <span className="sm mu">{t("drift.note.noSuchAccess")}</span>
              ) : null}
              {mode === "open" && item.kind === "missing" && item.level ? (
                <span className="sm mu">
                  {getReasonText(locale, "drift", "level_differs", {
                    actual: item.level.actual,
                    expected: item.level.expected,
                  })}
                </span>
              ) : null}
              {effectiveError ? (
                <div className="col" style={{ gap: 4 }}>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <StatusBadge
                      tone="err"
                      shape="cross"
                      label={
                        item.kind === "missing"
                          ? t("status.notGranted")
                          : t("drift.status.notEnforced")
                      }
                    />
                    <span className="sm err-tx">
                      {getReasonText(locale, "connector", effectiveError)}
                    </span>
                  </div>
                  {actionHint ? <span className="sm mu">{actionHint}</span> : null}
                  {isGroupIssue ? (
                    <Link
                      to="/admin/catalog/$id"
                      params={{ id: String(item.entitlement.id) }}
                      className="sm"
                    >
                      {t("drift.fixInCatalog")}
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        },
      }),
      driftColumnHelper.display({
        id: "detected",
        header: () => t("drift.col.detected"),
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="col" style={{ gap: 4 }}>
              <span className="mono">{formatDateTime(item.detectedAt, locale)}</span>
              {mode === "closed" && item.resolvedAt ? (
                <span className="sm mu mono">
                  {t("drift.resolvedAt", { time: formatDateTime(item.resolvedAt, locale) })}
                </span>
              ) : null}
            </div>
          );
        },
      }),
    ];

    if (mode === "closed") {
      baseCols.push(
        driftColumnHelper.display({
          id: "resolution",
          header: () => t("drift.col.resolution"),
          cell: ({ row }) => {
            const item = row.original;
            const resolution = item.resolution ?? "enforced";
            const labelKey =
              resolution === "accepted"
                ? ("drift.resolution.accepted" as const)
                : resolution === "disappeared"
                  ? ("drift.resolution.disappeared" as const)
                  : ("drift.resolution.enforced" as const);
            return (
              <div className="col" style={{ gap: 4 }}>
                <StatusBadge
                  tone={resolution === "disappeared" ? "muted" : "default"}
                  shape={resolution === "disappeared" ? "circle" : "check"}
                  label={t(labelKey)}
                />
                <span className="sm mu">{getClosedResolutionText(item, locale, resolution)}</span>
              </div>
            );
          },
        }),
      );
    } else {
      baseCols.push(
        driftColumnHelper.display({
          id: "actions",
          header: () => t("drift.col.actions"),
          cell: ({ row }) => {
            const item = row.original;
            if (item.isOwnAccount) {
              return <span className="sm mu">{t("drift.ownAccountCaption")}</span>;
            }
            if (inFlightTasks[item.id]) {
              return (
                <span>
                  <StatusBadge tone="now" shape="progress" label={t("drift.status.inProgress")} />
                </span>
              );
            }

            const hasError = Boolean(item.lastError ?? localErrors[item.id]);

            if (item.kind === "missing") {
              return (
                <span>
                  <Button variant="secondary" size="sm" onClick={() => onEnforce(item)}>
                    {hasError ? t("common.retry") : t("drift.action.grantAgain")}
                  </Button>
                </span>
              );
            }

            if (!item.person) {
              const menuItems: PopoverMenuItem[] = [
                {
                  id: "accept",
                  label: t("drift.action.accept"),
                  disabled: true,
                  onSelect: () => {},
                },
                {
                  id: "enforce",
                  label: hasError ? t("common.retry") : t("drift.action.enforce"),
                  danger: true,
                  onSelect: () => onEnforce(item),
                },
              ];

              return (
                <span>
                  {item.account ? (
                    <Button variant="secondary" size="sm" onClick={() => onLink(item)}>
                      {t("drift.action.link")}
                    </Button>
                  ) : null}
                  <PopoverMenu
                    triggerVariant="icon"
                    trigger={<MoreHorizontalIcon />}
                    triggerLabel={t("common.moreActions")}
                    items={menuItems}
                  />
                </span>
              );
            }

            const menuItems: PopoverMenuItem[] = [
              {
                id: "enforce",
                label: hasError ? t("common.retry") : t("drift.action.enforce"),
                danger: true,
                onSelect: () => onEnforce(item),
              },
            ];

            return (
              <span>
                <Button variant="secondary" size="sm" onClick={() => onAccept(item)}>
                  {t("drift.action.accept")}
                </Button>
                <PopoverMenu
                  triggerVariant="icon"
                  trigger={<MoreHorizontalIcon />}
                  triggerLabel={t("common.moreActions")}
                  items={menuItems}
                />
              </span>
            );
          },
        }),
      );
    }

    return baseCols;
  }, [inFlightTasks, localErrors, locale, mode, onAccept, onEnforce, onLink, summary, t]);

  const table = useTable({
    features: driftTableFeatures,
    columns,
    data: [...items],
    getRowId: (row) => String(row.id),
  });

  const rowMap = new Map(table.getCoreRowModel().rows.map((r) => [r.original.id, r]));

  const groups = useMemo(() => {
    const extra = items.filter((i) => i.kind === "extra");
    const missing = items.filter((i) => i.kind === "missing");
    return [
      { id: "extra", title: t("drift.filterExtra"), rows: extra },
      { id: "missing", title: t("drift.filterMissing"), rows: missing },
    ].filter((g) => g.rows.length > 0);
  }, [items, t]);

  const showGroupHeaders = groupByKind && items.length >= GROUP_THRESHOLD && groups.length > 1;

  const driftColumnMeta: Record<string, { label?: string; priorityClass?: string }> = {
    mode: { label: t("drift.col.mode"), priorityClass: "col-p-med" },
    account: { label: t("drift.col.account") },
    kind: { label: t("drift.col.kind") },
    detected: { label: t("drift.col.detected"), priorityClass: "col-p-low" },
    resolution: { label: t("drift.col.resolution") },
  };

  const getDriftHeaderClass = (columnId: string) => {
    if (columnId === "actions") return "num";
    return driftColumnMeta[columnId]?.priorityClass;
  };

  const getDriftCellClass = (columnId: string) => {
    if (columnId === "actions") return "act";
    return driftColumnMeta[columnId]?.priorityClass;
  };

  return (
    <div className="tbl-scroll">
      <table className="tbl">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th key={header.id} className={getDriftHeaderClass(header.column.id)}>
                  {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {showGroupHeaders
            ? groups.map((group, gIdx) => (
                <Fragment key={group.id}>
                  <tr className="grp-row">
                    <td colSpan={columns.length}>
                      <GroupHeader
                        title={group.title}
                        count={group.rows.length}
                        first={gIdx === 0}
                      />
                    </td>
                  </tr>
                  {group.rows.map((item) => {
                    const tableRow = rowMap.get(item.id);
                    if (!tableRow) return null;
                    return (
                      <tr key={tableRow.id}>
                        {tableRow.getAllCells().map((cell) => (
                          <td
                            key={cell.id}
                            className={getDriftCellClass(cell.column.id)}
                            data-label={driftColumnMeta[cell.column.id]?.label}
                          >
                            <table.FlexRender cell={cell} />
                            {cell.column.id === "access" ? (
                              <InlineTableMeta
                                cells={tableRow.getAllCells()}
                                classFor={getDriftCellClass}
                                labelFor={(id) => driftColumnMeta[id]?.label}
                                render={(item) => <table.FlexRender cell={item} />}
                              />
                            ) : null}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </Fragment>
              ))
            : table.getCoreRowModel().rows.map((row) => (
                <tr key={row.id}>
                  {row.getAllCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={getDriftCellClass(cell.column.id)}
                      data-label={driftColumnMeta[cell.column.id]?.label}
                    >
                      <table.FlexRender cell={cell} />
                      {cell.column.id === "access" ? (
                        <InlineTableMeta
                          cells={row.getAllCells()}
                          classFor={getDriftCellClass}
                          labelFor={(id) => driftColumnMeta[id]?.label}
                          render={(item) => <table.FlexRender cell={item} />}
                        />
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}

function renderRunMetric(value: number, locale: Locale) {
  return <span className="mono">{formatNumber(value, locale)}</span>;
}

export interface ReconcileRunsTableProps {
  runs: readonly ReconcileRun[];
}

export function ReconcileRunsTable({ runs }: ReconcileRunsTableProps) {
  const { t, locale } = useI18n();

  const columns = useMemo(
    () => [
      runColumnHelper.display({
        id: "system",
        header: () => t("drift.runs.colSystem"),
        cell: ({ row }) => {
          const run = row.original;
          return (
            <div className="cell-cut">
              <div className="row" style={{ gap: 12, minWidth: 0 }}>
                <SystemMark
                  name={run.system.name}
                  code={run.system.code}
                  mark={run.system.mark}
                  iconAt={run.system.iconAt}
                  size={32}
                />
                <Link
                  to="/systems/$code"
                  params={{ code: run.system.code }}
                  className="b cut row-link"
                  title={run.system.name}
                >
                  {run.system.name}
                </Link>
              </div>
            </div>
          );
        },
      }),
      runColumnHelper.display({
        id: "time",
        header: () => t("drift.runs.colTime"),
        cell: ({ row }) => {
          const run = row.original;
          return (
            <div className="col" style={{ gap: 4 }}>
              <span className="mono">{formatDateTime(run.startedAt, locale)}</span>
              {run.finishedAt ? (
                <span className="sm mu mono">{formatDateTime(run.finishedAt, locale)}</span>
              ) : null}
            </div>
          );
        },
      }),
      runColumnHelper.display({
        id: "ceiling",
        header: () => t("drift.runs.colCeiling"),
        cell: ({ row }) => <span>{t(getModeLabelKey(row.original.ceiling))}</span>,
      }),
      runColumnHelper.display({
        id: "checked",
        header: () => t("drift.runs.colChecked"),
        cell: ({ row }) => renderRunMetric(row.original.entitlementsChecked, locale),
      }),
      runColumnHelper.display({
        id: "extra",
        header: () => t("drift.runs.colExtra"),
        cell: ({ row }) => renderRunMetric(row.original.extraFound, locale),
      }),
      runColumnHelper.display({
        id: "missing",
        header: () => t("drift.runs.colMissing"),
        cell: ({ row }) => renderRunMetric(row.original.missingFound, locale),
      }),
      runColumnHelper.display({
        id: "enforced",
        header: () => t("drift.runs.colEnforced"),
        cell: ({ row }) => renderRunMetric(row.original.enforced, locale),
      }),
      runColumnHelper.display({
        id: "status",
        header: () => t("drift.runs.colStatus"),
        cell: ({ row }) => {
          const run = row.original;
          if (run.status === "running") {
            return (
              <StatusBadge tone="now" shape="progress" label={t("drift.runs.statusRunning")} />
            );
          }
          if (run.status === "failed") {
            return (
              <div className="cell-cut">
                <div className="col" style={{ gap: 4 }}>
                  <StatusBadge tone="err" shape="cross" label={t("drift.runs.statusFailed")} />
                  {run.error ? (
                    <span className="sm hint err-tx cut" title={run.error}>
                      {run.error}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          }
          return <StatusBadge tone="default" shape="check" label={t("drift.runs.statusDone")} />;
        },
      }),
    ],
    [locale, t],
  );

  const table = useTable({
    features: driftTableFeatures,
    columns,
    data: [...runs],
    getRowId: (row) => String(row.id),
  });

  const runColumnMeta: Record<string, { label?: string; className?: string }> = {
    time: { label: t("drift.runs.colTime"), className: "col-p-low" },
    ceiling: { label: t("drift.runs.colCeiling"), className: "col-p-med" },
    checked: { label: t("drift.runs.colChecked"), className: "num col-p-low" },
    extra: { label: t("drift.runs.colExtra"), className: "num col-p-med" },
    missing: { label: t("drift.runs.colMissing"), className: "num col-p-med" },
    enforced: { label: t("drift.runs.colEnforced"), className: "num col-p-low" },
    status: { label: t("drift.runs.colStatus") },
  };

  return (
    <div className="tbl-scroll">
      <table className="tbl">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th key={header.id} className={runColumnMeta[header.column.id]?.className}>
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
                  className={runColumnMeta[cell.column.id]?.className}
                  data-label={runColumnMeta[cell.column.id]?.label}
                >
                  <table.FlexRender cell={cell} />
                  {cell.column.id === "system" ? (
                    <InlineTableMeta
                      cells={row.getAllCells()}
                      classFor={(id) => runColumnMeta[id]?.className}
                      labelFor={(id) => runColumnMeta[id]?.label}
                      render={(item) => <table.FlexRender cell={item} />}
                    />
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
