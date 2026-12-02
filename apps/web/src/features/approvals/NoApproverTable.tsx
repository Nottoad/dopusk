import type { ApprovalQueueItem } from "@dopusk/contract";
import { Avatar, StatusBadge, SystemMark, Tag } from "@dopusk/ui";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useI18n } from "../../lib/i18n";
import { InlineTableMeta } from "../lists/InlineTableMeta";
import "../lists/row-link.css";
import { formatElapsedDuration, formatRequestNumber, mapPersonKindToAvatar } from "./utils";

const noApproverFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof noApproverFeatures, ApprovalQueueItem>();

export interface NoApproverTableProps {
  items: readonly ApprovalQueueItem[];
}

export function NoApproverTable({ items }: NoApproverTableProps) {
  const { t, locale } = useI18n();

  const columns = [
    columnHelper.display({
      id: "access",
      header: () => t("approvals.colAccess"),
      cell: ({ row }) => {
        const item = row.original;
        const { entitlement, requestId } = item;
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
      id: "requester",
      header: () => t("approvals.colRequester"),
      cell: ({ row }) => {
        const item = row.original;
        const isSelf = item.author.id === item.beneficiary.id;
        if (isSelf) {
          return (
            <div className="cell-cut">
              <div className="row" style={{ gap: 8, minWidth: 0 }}>
                <Avatar
                  seed={item.author.login}
                  kind={mapPersonKindToAvatar(item.author.kind)}
                  size={24}
                />
                <span className="cut" title={item.author.fullName}>
                  {item.author.fullName}
                </span>
              </div>
            </div>
          );
        }
        return (
          <div className="cell-cut">
            <div className="row flex-wrap" style={{ columnGap: 8, rowGap: 4, minWidth: 0 }}>
              <span className="row" style={{ gap: 8, minWidth: 0 }}>
                <Avatar
                  seed={item.author.login}
                  kind={mapPersonKindToAvatar(item.author.kind)}
                  size={24}
                />
                <span className="cut" title={item.author.fullName}>
                  {item.author.fullName}
                </span>
              </span>
              <span className="mu">{t("approvals.requestedForConnector")}</span>
              <span className="row" style={{ gap: 8, minWidth: 0 }}>
                <Avatar
                  seed={item.beneficiary.login}
                  kind={mapPersonKindToAvatar(item.beneficiary.kind)}
                  size={24}
                />
                <span className="cut" title={item.beneficiary.fullName}>
                  {item.beneficiary.fullName}
                </span>
              </span>
            </div>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "reason",
      header: () => t("approvals.colReason"),
      cell: ({ row }) => {
        const item = row.original;
        const waiting = formatElapsedDuration(item.requestCreatedAt, locale, t);
        const reasonLabel =
          item.stepsTotal === 2 && item.step === 2
            ? t("approvals.noApproverStep2")
            : t("approvals.noApproverNoOwner");
        return (
          <div className="col">
            <StatusBadge label={reasonLabel} tone="warn" shape="clock" />
            <span className="sm mu">{t("approvals.waitingDuration", { duration: waiting })}</span>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "actions",
      header: () => t("approvals.colActions"),
      cell: ({ row }) => (
        <span>
          <Link to={`/requests/${row.original.requestId}` as "/"} className="btn s">
            {t("approvals.toastOpenRequest")}
          </Link>
        </span>
      ),
    }),
  ];

  const table = useTable({
    features: noApproverFeatures,
    columns,
    data: items as ApprovalQueueItem[],
    getRowId: (row) => String(row.itemId),
  });

  const columnMeta: Record<string, { label?: string; priorityClass?: string }> = {
    requester: { label: t("approvals.colRequester") },
    reason: { label: t("approvals.colReason"), priorityClass: "col-p-med" },
  };

  return (
    <div className="tbl-scroll">
      <table className="tbl r2">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  className={
                    header.column.id === "actions"
                      ? "num"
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
                    ? "act"
                    : meta?.priorityClass
                      ? meta.priorityClass
                      : undefined;
                return (
                  <td key={cell.id} className={cls} data-label={meta?.label}>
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
