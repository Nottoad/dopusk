import type { DecidedApprovalItem } from "@dopusk/contract";
import { formatDateTime } from "@dopusk/i18n";
import { Avatar, StatusBadge, SystemMark, Tag } from "@dopusk/ui";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useI18n } from "../../lib/i18n";
import { InlineTableMeta } from "../lists/InlineTableMeta";
import "../lists/row-link.css";
import { formatRequestNumber, mapPersonKindToAvatar } from "./utils";

const decidedFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof decidedFeatures, DecidedApprovalItem>();

export interface DecidedTableProps {
  items: readonly DecidedApprovalItem[];
}

export function DecidedTable({ items }: DecidedTableProps) {
  const { t, locale } = useI18n();

  const columns = [
    columnHelper.display({
      id: "access",
      header: () => t("approvals.colAccess"),
      cell: ({ row }) => {
        const entry = row.original;
        const { entitlement, requestId } = entry.item;
        const subtitle = `${entitlement.system.name} · ${entitlement.code}`;
        return (
          <div className="cell-cut">
            <div className="row" style={{ gap: 12, minWidth: 0 }}>
              <SystemMark
                name={entitlement.system.name}
                code={entitlement.system.code}
                mark={entitlement.system.mark}
                iconAt={entitlement.system.iconAt}
                size={32}
              />
              <div className="col flex-1 min-w-0">
                <div className="row" style={{ gap: 8, minWidth: 0 }}>
                  <span className="b cut" title={entitlement.name}>
                    {entitlement.name}
                  </span>
                  {entitlement.approvalClass === "privileged" ? (
                    <Tag>{t("common.privileged")}</Tag>
                  ) : null}
                </div>
                <div className="row sm mu" style={{ gap: 8, minWidth: 0 }}>
                  <span className="cut" title={subtitle}>
                    {subtitle}
                  </span>
                  <Link
                    to={`/requests/${requestId}` as "/"}
                    className="nom row-link"
                    aria-label={`${t("approvals.requestLinkAria")} ${formatRequestNumber(requestId)}`}
                  >
                    {locale === "ru" ? "№\u00a0" : "#"}
                    <span className="mono">{formatRequestNumber(requestId)}</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "recipient",
      header: () => t("approvals.colRecipient"),
      cell: ({ row }) => {
        const { beneficiary } = row.original.item;
        return (
          <div className="cell-cut">
            <div className="row" style={{ gap: 8, minWidth: 0 }}>
              <Avatar
                seed={beneficiary.login}
                kind={mapPersonKindToAvatar(beneficiary.kind)}
                size={24}
              />
              <span className="cut" title={beneficiary.fullName}>
                {beneficiary.fullName}
              </span>
            </div>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "decision",
      header: () => t("approvals.colDecision"),
      cell: ({ row }) => {
        const { decision, item } = row.original;
        if (decision === "rejected") {
          return <StatusBadge label={t("status.rejected")} tone="err" shape="cross" />;
        }
        if (item.stepsTotal === 2 && item.step === 1) {
          return (
            <StatusBadge label={t("approvals.decidedAwaitingSecond")} tone="now" shape="clock" />
          );
        }
        return <StatusBadge label={t("approvals.decidedGranting")} tone="default" shape="check" />;
      },
    }),
    columnHelper.display({
      id: "comment",
      header: () => t("approvals.colComment"),
      cell: ({ row }) => {
        const comment = row.original.comment?.trim();
        if (!comment) {
          return <span className="mu">—</span>;
        }
        return (
          <div className="cell-cut">
            <span className="cut" title={comment}>
              {comment}
            </span>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "decidedAt",
      header: () => t("approvals.colTime"),
      cell: ({ row }) => (
        <span className="sm mu mono">{formatDateTime(row.original.decidedAt, locale)}</span>
      ),
    }),
  ];

  const table = useTable({
    features: decidedFeatures,
    columns,
    data: items as DecidedApprovalItem[],
    getRowId: (row) => `${row.item.itemId}-${row.decidedAt}`,
  });

  const columnMeta: Record<string, { label?: string; priorityClass?: string }> = {
    recipient: { label: t("approvals.colRecipient"), priorityClass: "col-p-med" },
    decision: { label: t("approvals.colDecision") },
    comment: { label: t("approvals.colComment"), priorityClass: "col-p-low" },
    decidedAt: { label: t("approvals.colTime"), priorityClass: "col-p-low" },
  };

  return (
    <div className="tbl-scroll">
      <table className="tbl r2">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th key={header.id} className={columnMeta[header.column.id]?.priorityClass}>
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
                return (
                  <td key={cell.id} className={meta?.priorityClass} data-label={meta?.label}>
                    <table.FlexRender cell={cell} />
                    {cell.column.id === "access" ? (
                      <InlineTableMeta
                        cells={row.getAllCells()}
                        classFor={(id) => columnMeta[id]?.priorityClass}
                        labelFor={(id) => columnMeta[id]?.label}
                        render={(item) => <table.FlexRender cell={item} />}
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
  );
}
