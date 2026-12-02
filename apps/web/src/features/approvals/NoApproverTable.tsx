import type { ApprovalQueueItem } from "@dopusk/contract";
import { Avatar, StatusBadge, SystemMark, Tag } from "@dopusk/ui";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useI18n } from "../../lib/i18n";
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
          <div className="row" style={{ gap: 12 }}>
            <SystemMark
              name={entitlement.system.name}
              code={entitlement.system.code}
              mark={entitlement.system.mark}
              iconAt={entitlement.system.iconAt}
              size={32}
            />
            <div className="col" style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="b cut" title={entitlement.name}>
                  {entitlement.name}
                </span>
                {entitlement.approvalClass === "privileged" ? (
                  <Tag>{t("common.privileged")}</Tag>
                ) : null}
              </div>
              <div className="row sm mu" style={{ gap: 8 }}>
                <span className="cut" title={subtitle}>
                  {subtitle}
                </span>
                <Link
                  to={`/requests/${requestId}` as "/"}
                  className="nom"
                  aria-label={`${t("approvals.requestLinkAria")} ${formatRequestNumber(requestId)}`}
                >
                  {locale === "ru" ? "№\u00a0" : "#"}
                  <span className="mono">{formatRequestNumber(requestId)}</span>
                </Link>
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
            <div className="row" style={{ gap: 8 }}>
              <Avatar
                seed={item.author.login}
                kind={mapPersonKindToAvatar(item.author.kind)}
                size={24}
              />
              <span className="cut" title={item.author.fullName}>
                {item.author.fullName}
              </span>
            </div>
          );
        }
        return (
          <div className="row flex-wrap" style={{ columnGap: 8, rowGap: 4 }}>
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

  return (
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
                className={
                  cell.column.id === "actions" ? "act md:h-18 md:py-2.5" : "md:h-18 md:py-2.5"
                }
              >
                <table.FlexRender cell={cell} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
