import type { AdminSystemSummary, ReconcileMode } from "@dopusk/contract";
import { formatTime, getReasonText } from "@dopusk/i18n";
import {
  Button,
  EmptyState,
  PageHead,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  SearchIcon,
  SkeletonRows,
  StatusBadge,
  SystemMark,
  useToast,
} from "@dopusk/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { TableMeta } from "../lists/TableMeta";
import "../lists/row-link.css";
import {
  adminSystemsQueryOptions,
  checkSystemConnectionMutationOptions,
  meQueryOptions,
  refreshSystemSnapshotMutationOptions,
  systemKeys,
} from "../../services";
import { SnapshotData } from "../snapshot/SnapshotData";
import { getConnectionCheckError, getConnectorError } from "../systems/connectionCheck";
import { type JobFailure, toJobFailure, useJobFailureText } from "../tasks/jobFailure";
import { useJobPoll } from "../tasks/useJobPoll";
import { BlockErrorState, LostConnectionBanner, NoAccessState } from "./StateScreens";

interface CheckResultState {
  ok: boolean;
  checkedAt?: string;
  failure?: JobFailure;
}

const SECRET_KEY_RE = /secret|token|password|credential|private|apikey|api_key/i;

function formatSafeConnection(connection: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(connection)) {
    if (SECRET_KEY_RE.test(key)) continue;
    if (typeof value === "string" && value.trim().length > 0) {
      parts.push(value.trim());
    }
  }
  return parts.join(" · ");
}

function SystemTaskPollers({
  system,
  checkTaskId,
  refreshTaskId,
  onCheckDone,
  onCheckFailed,
  onRefreshDone,
  onRefreshFailed,
}: {
  system: AdminSystemSummary;
  checkTaskId?: number;
  refreshTaskId?: number;
  onCheckDone: (code: string, checkedAt?: string) => void;
  onCheckFailed: (code: string, failure: JobFailure) => void;
  onRefreshDone: (code: string) => void;
  onRefreshFailed: (code: string, failure: JobFailure) => void;
}) {
  useJobPoll({
    taskId: checkTaskId ?? null,
    onSuccess: (task) => {
      const code = getConnectionCheckError(task);
      if (code) {
        onCheckFailed(system.code, { code });
      } else {
        onCheckDone(system.code, task.finishedAt ?? task.createdAt);
      }
    },
    onError: (task, _error, info) => onCheckFailed(system.code, toJobFailure(task?.error, info)),
  });

  useJobPoll({
    taskId: refreshTaskId ?? null,
    invalidateQueryKeys: [systemKeys.adminList],
    onSuccess: () => onRefreshDone(system.code),
    onError: (task, _error, info) => onRefreshFailed(system.code, toJobFailure(task?.error, info)),
  });

  return null;
}

const systemsTableFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof systemsTableFeatures, AdminSystemSummary>();

export interface SystemsViewProps {
  queryText?: string;
  onQueryChange?: (nextQuery: string | undefined) => void;
}

export function SystemsView({ queryText = "", onQueryChange }: SystemsViewProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const meQuery = useQuery(meQueryOptions());
  const isAdmin = meQuery.data?.role === "admin";

  const systemsQuery = useQuery({
    ...adminSystemsQueryOptions(),
    enabled: isAdmin,
  });

  const checkMutation = useMutation(checkSystemConnectionMutationOptions());
  const refreshMutation = useMutation(refreshSystemSnapshotMutationOptions());

  const [checkTaskIds, setCheckTaskIds] = useState<Record<string, number>>({});
  const [refreshTaskIds, setRefreshTaskIds] = useState<Record<string, number>>({});
  const [checkResults, setCheckResults] = useState<Record<string, CheckResultState>>({});
  const [refreshErrors, setRefreshErrors] = useState<Record<string, JobFailure | null>>({});
  const failureText = useJobFailureText();

  const allSystems = systemsQuery.data?.items ?? [];
  const normalizedFilter = queryText.trim().toLowerCase();
  const filteredSystems = useMemo(() => {
    if (!normalizedFilter) return allSystems;
    return allSystems.filter(
      (sys) =>
        sys.name.toLowerCase().includes(normalizedFilter) ||
        sys.code.toLowerCase().includes(normalizedFilter) ||
        sys.type.toLowerCase().includes(normalizedFilter),
    );
  }, [allSystems, normalizedFilter]);

  const modeLabel = (mode: ReconcileMode): string => {
    switch (mode) {
      case "off":
        return t("systems.mode.off");
      case "observe":
        return t("systems.mode.observe");
      case "enforce":
        return t("systems.mode.enforce");
    }
  };

  const handleTestConnection = (sys: AdminSystemSummary) => {
    setCheckResults((prev) => {
      const next = { ...prev };
      delete next[sys.code];
      return next;
    });
    checkMutation.mutate(sys.code, {
      onSuccess: (accepted) => {
        setCheckTaskIds((prev) => ({ ...prev, [sys.code]: accepted.taskId }));
      },
      onError: (err) => {
        const code = getConnectorError(err);
        setCheckResults((prev) => ({
          ...prev,
          [sys.code]: { ok: false, failure: { code } },
        }));
      },
    });
  };

  const handleRefreshSnapshot = (sys: AdminSystemSummary) => {
    setRefreshErrors((prev) => ({ ...prev, [sys.code]: null }));
    refreshMutation.mutate(sys.code, {
      onSuccess: (accepted) => {
        setRefreshTaskIds((prev) => ({ ...prev, [sys.code]: accepted.taskId }));
      },
      onError: () => {
        setRefreshErrors((prev) => ({ ...prev, [sys.code]: { code: "unknown" } }));
      },
    });
  };

  const compactCheck = (sys: AdminSystemSummary) => {
    if (checkTaskIds[sys.code]) return t("systems.checking");
    const result = checkResults[sys.code] ?? sys.lastCheck;
    if (!result) return t("systems.notChecked");
    const status = t(result.ok ? "systems.connected" : "systems.notConnected");
    return result.ok && result.checkedAt
      ? `${status} ${formatTime(result.checkedAt, locale)}`
      : status;
  };

  const columns = [
    columnHelper.display({
      id: "system",
      header: () => t("systems.colSystem"),
      cell: ({ row }) => {
        const sys = row.original;
        const conn = formatSafeConnection(sys.connection);
        return (
          <div className="cell-cut">
            <div className="row" style={{ gap: 12, minWidth: 0 }}>
              <SystemMark
                name={sys.name}
                code={sys.code}
                mark={sys.mark}
                iconAt={sys.iconAt}
                size={32}
              />
              <div className="col flex-1 min-w-0">
                <Link
                  to="/systems/$code"
                  params={{ code: sys.code }}
                  className="b cut row-link"
                  title={sys.name}
                >
                  {sys.name}
                </Link>
                <span className="sm mu mono cut" title={conn || sys.type}>
                  {conn || sys.type}
                </span>
              </div>
            </div>
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "ceiling",
      header: () => t("systems.colCeiling"),
      cell: ({ row }) => {
        const sys = row.original;
        return (
          <div className="col">
            <span>{modeLabel(sys.reconcileCeiling)}</span>
            {sys.effectiveCeiling !== sys.reconcileCeiling ? (
              <span className="sm mu">
                {t("systems.effectiveCeiling", { mode: modeLabel(sys.effectiveCeiling) })}
              </span>
            ) : null}
          </div>
        );
      },
    }),
    columnHelper.display({
      id: "snapshot",
      header: () => t("systems.colSnapshot"),
      cell: ({ row }) => {
        const sys = row.original;
        const isRefreshing = Boolean(refreshTaskIds[sys.code]);
        const refreshFailure = refreshErrors[sys.code];
        return (
          <SnapshotData
            snapshotAt={sys.snapshotAt}
            snapshotMissing={sys.snapshotMissing}
            isRefreshing={isRefreshing}
            errorText={refreshFailure ? failureText(refreshFailure) : undefined}
            refreshAriaLabel={`${t("systems.refreshSnapshot")}: ${sys.name}`}
            onRefresh={() => handleRefreshSnapshot(sys)}
          />
        );
      },
    }),
    columnHelper.display({
      id: "check",
      header: () => t("systems.colCheck"),
      cell: ({ row }) => {
        const sys = row.original;
        const isChecking = Boolean(checkTaskIds[sys.code]);
        if (isChecking) {
          return <StatusBadge label={t("systems.checking")} tone="now" shape="progress" />;
        }

        const live = checkResults[sys.code];
        if (live) {
          if (live.ok) {
            return (
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <StatusBadge label={t("systems.connected")} tone="default" shape="check" />
                {live.checkedAt ? (
                  <span className="sm mu mono">{formatTime(live.checkedAt, locale)}</span>
                ) : null}
              </div>
            );
          }
          return (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <StatusBadge label={t("systems.notConnected")} tone="err" shape="cross" />
              <span className="sm mu">{failureText(live.failure ?? { code: "unknown" })}</span>
            </div>
          );
        }

        if (sys.lastCheck) {
          if (sys.lastCheck.ok) {
            return (
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <StatusBadge label={t("systems.connected")} tone="default" shape="check" />
                <span className="sm mu mono">{formatTime(sys.lastCheck.checkedAt, locale)}</span>
              </div>
            );
          }
          return (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <StatusBadge label={t("systems.notConnected")} tone="err" shape="cross" />
              <span className="sm mu">
                {sys.lastCheck.message ?? getReasonText(locale, "connector", "unknown")}
              </span>
            </div>
          );
        }

        return <StatusBadge label={t("systems.notChecked")} tone="muted" shape="circle" />;
      },
    }),
    columnHelper.display({
      id: "actions",
      header: () => t("systems.colActions"),
      cell: ({ row }) => {
        const sys = row.original;
        const isChecking = Boolean(checkTaskIds[sys.code]);
        return (
          <span>
            <Button
              variant="secondary"
              size="sm"
              busy={isChecking}
              busyLabel={t("systems.checking")}
              onClick={() => handleTestConnection(sys)}
            >
              {t("systems.testConnection")}
            </Button>
          </span>
        );
      },
    }),
  ];

  const table = useTable({
    features: systemsTableFeatures,
    columns,
    data: filteredSystems,
  });

  if (meQuery.data && !isAdmin) {
    return <NoAccessState requiredAccess="admin" />;
  }

  if (systemsQuery.error instanceof ApiError && systemsQuery.error.is("forbidden")) {
    return (
      <NoAccessState
        requiredAccess="admin"
        description={getErrorDisplay(systemsQuery.error, locale).description}
      />
    );
  }

  return (
    <div className="stack">
      <PageHead title={t("systems.title")} lead={t("systems.lead")} />

      {systemsQuery.isError && systemsQuery.data ? (
        <LostConnectionBanner
          lastDataAt={systemsQuery.dataUpdatedAt}
          onRetry={() => void systemsQuery.refetch()}
        />
      ) : null}

      {allSystems.map((sys) => (
        <SystemTaskPollers
          key={sys.code}
          system={sys}
          checkTaskId={checkTaskIds[sys.code]}
          refreshTaskId={refreshTaskIds[sys.code]}
          onCheckDone={(code, checkedAt) => {
            setCheckTaskIds((prev) => {
              const next = { ...prev };
              delete next[code];
              return next;
            });
            setCheckResults((prev) => ({
              ...prev,
              [code]: { ok: true, checkedAt },
            }));
            void queryClient.invalidateQueries({ queryKey: systemKeys.adminList });
            toast.showSuccess(t("systems.toastConnected", { system: sys.name }));
          }}
          onCheckFailed={(code, failure) => {
            void queryClient.invalidateQueries({ queryKey: systemKeys.adminList });
            setCheckTaskIds((prev) => {
              const next = { ...prev };
              delete next[code];
              return next;
            });
            setCheckResults((prev) => ({
              ...prev,
              [code]: { ok: false, failure },
            }));
          }}
          onRefreshDone={(code) => {
            setRefreshTaskIds((prev) => {
              const next = { ...prev };
              delete next[code];
              return next;
            });
            toast.showSuccess(t("systems.toastRefreshed", { system: sys.name }));
          }}
          onRefreshFailed={(code, failure) => {
            setRefreshTaskIds((prev) => {
              const next = { ...prev };
              delete next[code];
              return next;
            });
            setRefreshErrors((prev) => ({ ...prev, [code]: failure }));
          }}
        />
      ))}

      <Panel>
        <PanelHeader tools>
          <div className="fld c fld-filter">
            <SearchIcon />
            <input
              type="search"
              value={queryText}
              aria-label={t("systems.searchAria")}
              placeholder={t("systems.searchPlaceholder")}
              onChange={(e) => onQueryChange?.(e.target.value || undefined)}
            />
          </div>
          <span className="sp" />
        </PanelHeader>

        <PanelBody>
          {systemsQuery.isLoading ? (
            <SkeletonRows rows={3} />
          ) : systemsQuery.isError && !systemsQuery.data ? (
            <BlockErrorState
              description={getErrorDisplay(systemsQuery.error, locale).description}
              onRetry={() => void systemsQuery.refetch()}
            />
          ) : allSystems.length === 0 ? (
            <EmptyState
              art="empty"
              title={t("systems.emptyTitle")}
              description={t("systems.emptyBody")}
            />
          ) : filteredSystems.length === 0 ? (
            <EmptyState
              art="search"
              title={t("kit.state.searchTitle")}
              description={t("kit.state.searchBody")}
              action={
                <Button variant="secondary" size="sm" onClick={() => onQueryChange?.(undefined)}>
                  {t("common.resetFilters")}
                </Button>
              }
            />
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
                              : header.column.id === "ceiling" || header.column.id === "check"
                                ? "col-p-med"
                                : undefined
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
                        const colId = cell.column.id;
                        const cls =
                          colId === "system"
                            ? "col-main"
                            : colId === "actions"
                              ? "act col-fit"
                              : colId === "ceiling" || colId === "check"
                                ? "col-p-med"
                                : undefined;
                        const label =
                          colId === "ceiling"
                            ? t("systems.colCeiling")
                            : colId === "snapshot"
                              ? t("systems.colSnapshot")
                              : colId === "check"
                                ? t("systems.colCheck")
                                : undefined;
                        return (
                          <td key={cell.id} className={cls} data-label={label}>
                            <table.FlexRender cell={cell} />
                            {colId === "system" ? (
                              <TableMeta
                                med={[
                                  t("common.reconciliationMode", {
                                    mode: modeLabel(row.original.reconcileCeiling),
                                  }),
                                  compactCheck(row.original),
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

        {allSystems.length > 0 ? (
          <PanelFooter
            count={t("systems.footerCount", { count: filteredSystems.length })}
            note={t("systems.footerNote")}
          />
        ) : null}
      </Panel>
    </div>
  );
}
