import type {
  AdminCatalogItem,
  AdminSystemSummary,
  AdminSystemsListResponse,
  ConnectorErrorReason,
  OwnerPerson,
  PersonDirectoryItem,
  ReconcileMode,
} from "@dopusk/contract";
import { formatTime, getReasonText } from "@dopusk/i18n";
import {
  Avatar,
  Button,
  ConfirmDialog,
  EmptyState,
  OwnerChip,
  PageHead,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  SearchIcon,
  SkeletonRows,
  StatusBadge,
  SystemMark,
  Tag,
  useToast,
} from "@dopusk/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  adminCatalogQueryOptions,
  adminSystemsQueryOptions,
  catalogKeys,
  checkSystemConnectionMutationOptions,
  meQueryOptions,
  peopleListQueryOptions,
  refreshSystemSnapshotMutationOptions,
  setSystemOwnersMutationOptions,
  systemKeys,
} from "../../services";
import {
  BlockErrorState,
  LostConnectionBanner,
  NoAccessState,
  NotFoundState,
} from "../shell/StateScreens";
import { SnapshotData } from "../snapshot/SnapshotData";
import { useJobPoll } from "../tasks/useJobPoll";

interface CheckResultState {
  ok: boolean;
  checkedAt?: string;
  errorCode?: ConnectorErrorReason | null;
}

const SECRET_KEY_RE = /secret|token|password|credential|private|apikey|api_key/i;

function formatSafeConnection(connection: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(connection)) {
    if (SECRET_KEY_RE.test(key)) continue;
    if (typeof value === "string" && value.trim().length > 0) {
      parts.push(`${key}: ${value.trim()}`);
    }
  }
  return parts.join(" · ");
}

export interface SystemDetailViewProps {
  code: string;
}

export function SystemDetailView({ code }: SystemDetailViewProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const searchInputId = useId();
  const searchListboxId = useId();

  const meQuery = useQuery(meQueryOptions());
  const isAdmin = meQuery.data?.role === "admin";

  const systemsQuery = useQuery({
    ...adminSystemsQueryOptions(),
    enabled: isAdmin,
  });

  const catalogQuery = useQuery({
    ...adminCatalogQueryOptions({ system: code }),
    enabled: isAdmin,
  });

  const setOwnersMutation = useMutation(setSystemOwnersMutationOptions());
  const checkMutation = useMutation(checkSystemConnectionMutationOptions());
  const refreshMutation = useMutation(refreshSystemSnapshotMutationOptions());

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [ownersError, setOwnersError] = useState<string | null>(null);
  const [pendingLastOwner, setPendingLastOwner] = useState<OwnerPerson | null>(null);

  const [checkTaskId, setCheckTaskId] = useState<number | null>(null);
  const [refreshTaskId, setRefreshTaskId] = useState<number | null>(null);
  const [checkResult, setCheckResult] = useState<CheckResultState | null>(null);
  const [refreshError, setRefreshError] = useState<ConnectorErrorReason | null>(null);

  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const peopleQuery = useQuery({
    ...peopleListQueryOptions({ q: debouncedQuery, status: "active", limit: 8 }),
    enabled: isAdmin && debouncedQuery.length >= 2,
  });

  const system: AdminSystemSummary | undefined = useMemo(
    () => systemsQuery.data?.items.find((item) => item.code === code),
    [systemsQuery.data, code],
  );

  const currentOwners: OwnerPerson[] = system?.owners ?? [];
  const ownerIds = useMemo(() => new Set(currentOwners.map((o) => o.id)), [currentOwners]);

  const entitlements: AdminCatalogItem[] = catalogQuery.data?.items ?? [];
  const unownedWithoutSystemCount = useMemo(
    () => entitlements.filter((item) => item.owners.every((o) => o.inherited)).length,
    [entitlements],
  );

  const checkPoll = useJobPoll({
    taskId: checkTaskId,
    onSuccess: (task) => {
      setCheckTaskId(null);
      setCheckResult({ ok: true, checkedAt: task.finishedAt ?? task.createdAt });
      void queryClient.invalidateQueries({ queryKey: systemKeys.adminList });
      if (system) {
        toast.showSuccess(t("systems.toastConnected", { system: system.name }));
      }
    },
    onError: (task) => {
      setCheckTaskId(null);
      setCheckResult({ ok: false, errorCode: task?.error ?? "unknown" });
    },
  });

  const refreshPoll = useJobPoll({
    taskId: refreshTaskId,
    invalidateQueryKeys: [systemKeys.adminList],
    onSuccess: () => {
      setRefreshTaskId(null);
      if (system) {
        toast.showSuccess(t("systems.toastRefreshed", { system: system.name }));
      }
    },
    onError: (task) => {
      setRefreshTaskId(null);
      setRefreshError(task?.error ?? "unknown");
    },
  });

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

  const applyOwnersUpdate = (
    nextOwners: OwnerPerson[],
    previousOwners: OwnerPerson[],
    onSuccessToast: () => void,
  ) => {
    setOwnersError(null);
    queryClient.setQueryData<AdminSystemsListResponse>(systemKeys.adminList, (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((item) =>
          item.code === code ? { ...item, owners: nextOwners } : item,
        ),
      };
    });

    setOwnersMutation.mutate(
      { code, body: { personIds: nextOwners.map((o) => o.id) } },
      {
        onSuccess: (res) => {
          queryClient.setQueryData<AdminSystemsListResponse>(systemKeys.adminList, (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((item) =>
                item.code === code ? { ...item, owners: res.owners } : item,
              ),
            };
          });
          void queryClient.invalidateQueries({ queryKey: catalogKeys.adminList({ system: code }) });
          onSuccessToast();
        },
        onError: (err) => {
          queryClient.setQueryData<AdminSystemsListResponse>(systemKeys.adminList, (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((item) =>
                item.code === code ? { ...item, owners: previousOwners } : item,
              ),
            };
          });
          setOwnersError(
            err instanceof ApiError
              ? getErrorDisplay(err, locale).description
              : t("systemDetail.owners.saveError"),
          );
        },
      },
    );
  };

  const handleAddOwner = (person: PersonDirectoryItem) => {
    if (!system || ownerIds.has(person.id)) return;
    const previousOwners = currentOwners;
    const nextOwner: OwnerPerson = {
      id: person.id,
      login: person.login,
      fullName: person.fullName,
      inherited: false,
    };
    const nextOwners = [...previousOwners, nextOwner];
    setSearchQuery("");
    setDebouncedQuery("");
    setSearchOpen(false);

    applyOwnersUpdate(nextOwners, previousOwners, () => {
      toast.showSuccess(
        t("systemDetail.owners.toastAdded", { person: person.fullName, system: system.name }),
        {
          label: t("systemDetail.owners.undo"),
          onClick: () => {
            applyOwnersUpdate(previousOwners, nextOwners, () => {});
          },
        },
      );
    });
  };

  const executeRemoveOwner = (owner: OwnerPerson) => {
    if (!system) return;
    const previousOwners = currentOwners;
    const nextOwners = previousOwners.filter((o) => o.id !== owner.id);
    applyOwnersUpdate(nextOwners, previousOwners, () => {
      toast.showSuccess(
        t("systemDetail.owners.toastRemoved", { person: owner.fullName, system: system.name }),
        {
          label: t("systemDetail.owners.undo"),
          onClick: () => {
            applyOwnersUpdate(previousOwners, nextOwners, () => {});
          },
        },
      );
    });
  };

  const handleRemoveOwnerClick = (owner: OwnerPerson) => {
    if (currentOwners.length <= 1) {
      setPendingLastOwner(owner);
      return;
    }
    executeRemoveOwner(owner);
  };

  const handleTestConnection = () => {
    if (!system) return;
    setCheckResult(null);
    checkMutation.mutate(system.code, {
      onSuccess: (accepted) => {
        setCheckTaskId(accepted.taskId);
      },
      onError: (err) => {
        const reason =
          err instanceof ApiError && err.reason ? (err.reason as ConnectorErrorReason) : "unknown";
        setCheckResult({ ok: false, errorCode: reason });
      },
    });
  };

  const handleRefreshSnapshot = () => {
    if (!system) return;
    setRefreshError(null);
    refreshMutation.mutate(system.code, {
      onSuccess: (accepted) => {
        setRefreshTaskId(accepted.taskId);
      },
      onError: () => {
        setRefreshError("unknown");
      },
    });
  };

  const searchResults = peopleQuery.data?.items ?? [];
  const selectableResults = useMemo(
    () => searchResults.filter((p) => !ownerIds.has(p.id)),
    [searchResults, ownerIds],
  );

  useEffect(() => {
    setHighlightedIdx(0);
  }, [debouncedQuery, searchResults.length]);

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!searchOpen || debouncedQuery.length < 2) {
      if (event.key === "Escape") {
        setSearchOpen(false);
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (selectableResults.length > 0) {
        setHighlightedIdx((prev) => (prev + 1) % selectableResults.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (selectableResults.length > 0) {
        setHighlightedIdx(
          (prev) => (prev - 1 + selectableResults.length) % selectableResults.length,
        );
      }
    } else if (event.key === "Enter") {
      const target = selectableResults[highlightedIdx];
      if (target) {
        event.preventDefault();
        handleAddOwner(target);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      setSearchOpen(false);
    }
  };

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

  if (systemsQuery.isLoading) {
    return (
      <div className="stack">
        <PageHead
          crumbs={
            <>
              <Link to="/admin/systems">{t("nav.systems")}</Link>
              <span aria-hidden="true">/</span>
              <span>{code}</span>
            </>
          }
          title={code}
          lead={t("systemDetail.lead")}
        />
        <Panel>
          <PanelBody>
            <SkeletonRows rows={3} />
          </PanelBody>
        </Panel>
      </div>
    );
  }

  if (systemsQuery.isError && !systemsQuery.data) {
    return (
      <div className="stack">
        <PageHead
          crumbs={
            <>
              <Link to="/admin/systems">{t("nav.systems")}</Link>
              <span aria-hidden="true">/</span>
              <span>{code}</span>
            </>
          }
          title={code}
          lead={t("systemDetail.lead")}
        />
        <Panel>
          <BlockErrorState
            description={getErrorDisplay(systemsQuery.error, locale).description}
            onRetry={() => void systemsQuery.refetch()}
          />
        </Panel>
      </div>
    );
  }

  if (!system) {
    return <NotFoundState />;
  }

  const isChecking = Boolean(checkTaskId) || checkMutation.isPending || checkPoll.isPolling;
  const isRefreshing = Boolean(refreshTaskId) || refreshMutation.isPending || refreshPoll.isPolling;
  const safeConn = formatSafeConnection(system.connection);

  const renderCheckStatus = () => {
    if (isChecking) {
      return <StatusBadge label={t("systems.checking")} tone="now" shape="progress" />;
    }
    if (checkResult) {
      if (checkResult.ok) {
        return (
          <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <StatusBadge label={t("systems.connected")} tone="default" shape="check" />
            {checkResult.checkedAt ? (
              <span className="sm mu mono">{formatTime(checkResult.checkedAt, locale)}</span>
            ) : null}
          </span>
        );
      }
      return (
        <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <StatusBadge label={t("systems.notConnected")} tone="err" shape="cross" />
          <span className="sm mu">
            {getReasonText(locale, "connector", checkResult.errorCode ?? "unknown")}
          </span>
        </span>
      );
    }
    if (system.lastCheck) {
      if (system.lastCheck.ok) {
        return (
          <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <StatusBadge label={t("systems.connected")} tone="default" shape="check" />
            <span className="sm mu mono">{formatTime(system.lastCheck.checkedAt, locale)}</span>
          </span>
        );
      }
      return (
        <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <StatusBadge label={t("systems.notConnected")} tone="err" shape="cross" />
          <span className="sm mu">
            {system.lastCheck.message ?? getReasonText(locale, "connector", "unknown")}
          </span>
        </span>
      );
    }
    return <StatusBadge label={t("systems.notChecked")} tone="muted" shape="circle" />;
  };

  return (
    <div className="stack">
      <PageHead
        crumbs={
          <>
            <Link to="/admin/systems">{t("nav.systems")}</Link>
            <span aria-hidden="true">/</span>
            <span>{system.name}</span>
          </>
        }
        title={
          <span className="ph-ttl">
            <SystemMark
              name={system.name}
              code={system.code}
              mark={system.mark}
              iconAt={system.iconAt}
              size={40}
            />
            <span>{system.name}</span>
          </span>
        }
        lead={t("systemDetail.lead")}
        who={
          <span className="meta sm mu">
            <span>
              {t("systemDetail.metaCeiling", { mode: modeLabel(system.effectiveCeiling) })}
            </span>
          </span>
        }
        actions={
          <>
            <Link
              to={"/audit" as "/"}
              search={{ objectType: "target_system" } as never}
              className="btn t"
            >
              {t("settings.historyLink")}
            </Link>
            <Button
              variant="secondary"
              size="sm"
              busy={isChecking}
              busyLabel={t("systems.checking")}
              onClick={handleTestConnection}
            >
              {t("systems.testConnection")}
            </Button>
          </>
        }
      />

      {systemsQuery.isError ? (
        <LostConnectionBanner
          lastDataAt={systemsQuery.dataUpdatedAt}
          onRetry={() => void systemsQuery.refetch()}
        />
      ) : null}

      <div className="cols">
        <div className="stack">
          <Panel>
            <PanelHeader
              title={t("systemDetail.owners.title")}
              subtitle={t("systemDetail.owners.subtitle", { system: system.name })}
            />
            <PanelBody pad>
              <div className="col" style={{ gap: 16 }}>
                {currentOwners.length > 0 ? (
                  <div className="acts">
                    {currentOwners.map((owner) => (
                      <OwnerChip
                        key={owner.id}
                        avatar={<Avatar seed={owner.login} size={24} />}
                        label={owner.fullName}
                        removeLabel={t("systemDetail.owners.removeAria", {
                          person: owner.fullName,
                        })}
                        disabled={setOwnersMutation.isPending}
                        onRemove={() => handleRemoveOwnerClick(owner)}
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    variant="inline"
                    title={t("systemDetail.owners.emptyTitle")}
                    description={t("systemDetail.owners.emptyBody", { system: system.name })}
                  />
                )}

                {ownersError ? <p className="hint err-tx">{ownersError}</p> : null}

                <div ref={searchWrapRef} className="col relative" style={{ gap: 4 }}>
                  <label htmlFor={searchInputId} className="lab">
                    {t("systemDetail.owners.addLabel")}
                  </label>
                  <div className="fld c">
                    <SearchIcon />
                    <input
                      id={searchInputId}
                      type="text"
                      role="combobox"
                      aria-autocomplete="list"
                      aria-controls={searchListboxId}
                      value={searchQuery}
                      placeholder={t("systemDetail.owners.searchPlaceholder")}
                      aria-label={t("systemDetail.owners.addLabel")}
                      aria-expanded={searchOpen && debouncedQuery.length >= 2}
                      onFocus={() => setSearchOpen(true)}
                      onBlur={() => {
                        window.setTimeout(() => setSearchOpen(false), 150);
                      }}
                      onKeyDown={handleSearchKeyDown}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setSearchOpen(true);
                      }}
                    />
                  </div>
                  <span className="hint">{t("systemDetail.owners.searchHint")}</span>

                  {searchOpen && debouncedQuery.length >= 2 ? (
                    <div
                      id={searchListboxId}
                      className="tb-search-pop"
                      role="listbox"
                      aria-label={t("systemDetail.owners.addLabel")}
                    >
                      {peopleQuery.isLoading ? (
                        <SkeletonRows rows={2} />
                      ) : searchResults.length === 0 ? (
                        <p className="sm mu">{t("systemDetail.owners.noSearchResults")}</p>
                      ) : (
                        searchResults.map((person) => {
                          const already = ownerIds.has(person.id);
                          const selectableIdx = selectableResults.findIndex(
                            (p) => p.id === person.id,
                          );
                          const highlighted = !already && selectableIdx === highlightedIdx;
                          return (
                            <button
                              key={person.id}
                              type="button"
                              role="option"
                              aria-selected={highlighted}
                              data-highlighted={highlighted ? "" : undefined}
                              disabled={already}
                              className="menu-item justify-between"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleAddOwner(person)}
                            >
                              <span className="row min-w-0 flex-1" style={{ gap: 8 }}>
                                <Avatar seed={person.login} size={24} />
                                <span className="cut" title={person.fullName}>
                                  {person.fullName}
                                </span>
                                <span className="sm mu mono cut" title={person.login}>
                                  {person.login}
                                </span>
                              </span>
                              {already ? (
                                <span className="sm mu">
                                  {t("systemDetail.owners.alreadyOwner")}
                                </span>
                              ) : null}
                            </button>
                          );
                        })
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            </PanelBody>
            <PanelFooter note={t("systemDetail.owners.footerNote")} />
          </Panel>

          <Panel>
            <PanelHeader
              title={t("systemDetail.access.title")}
              subtitle={t("systemDetail.access.subtitle", { count: entitlements.length })}
            />
            <PanelBody>
              {catalogQuery.isLoading ? (
                <SkeletonRows rows={3} />
              ) : catalogQuery.isError ? (
                <BlockErrorState
                  description={getErrorDisplay(catalogQuery.error, locale).description}
                  onRetry={() => void catalogQuery.refetch()}
                />
              ) : entitlements.length === 0 ? (
                <EmptyState
                  variant="inline"
                  title={t("systemDetail.access.emptyTitle")}
                  description={t("systemDetail.access.emptyBody")}
                />
              ) : (
                entitlements.map((item) => (
                  <div key={item.id} className="li flex-wrap sm:flex-nowrap justify-between">
                    <div className="col w-full sm:w-auto sm:flex-1 min-w-0" style={{ gap: 4 }}>
                      <div className="row" style={{ gap: 8 }}>
                        <span className="b cut" title={item.name}>
                          {item.name}
                        </span>
                        {item.approvalClass === "privileged" ? (
                          <Tag>{t("common.privileged")}</Tag>
                        ) : null}
                      </div>
                      <span className="sm mu mono cut" title={item.externalObject}>
                        {item.externalObject}
                      </span>
                    </div>
                    <div className="row w-full sm:w-auto sm:max-w-xs" style={{ gap: 8 }}>
                      {item.owners.length > 0 ? (
                        <span className="sm mu">
                          {item.owners.map((o) => o.fullName).join(", ")}
                          {item.owners.every((o) => o.inherited)
                            ? ` (${t("systemDetail.access.inheritedNote")})`
                            : ""}
                        </span>
                      ) : (
                        <span className="sm mu">{t("systemDetail.owners.emptyTitle")}</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </PanelBody>
          </Panel>
        </div>

        <aside className="stack">
          <Panel>
            <PanelHeader title={t("systemDetail.connection.title")} />
            <dl className="panel-b pad col" style={{ gap: 16, margin: 0 }}>
              <div className="col" style={{ gap: 4 }}>
                <dt className="sm mu">{t("systemDetail.connection.type")}</dt>
                <dd
                  className="mono13"
                  style={{ margin: 0, whiteSpace: "normal", overflowWrap: "anywhere" }}
                >
                  {system.type}
                </dd>
              </div>
              {safeConn ? (
                <div className="col" style={{ gap: 4 }}>
                  <dt className="sm mu">{t("systemDetail.connection.address")}</dt>
                  <dd
                    className="mono"
                    style={{ margin: 0, whiteSpace: "normal", overflowWrap: "anywhere" }}
                  >
                    {safeConn}
                  </dd>
                </div>
              ) : null}
              <div className="col" style={{ gap: 4 }}>
                <dt className="sm mu">{t("systemDetail.connection.ceiling")}</dt>
                <dd style={{ margin: 0 }}>
                  {modeLabel(system.reconcileCeiling)}
                  {system.effectiveCeiling !== system.reconcileCeiling
                    ? ` · ${t("systems.effectiveCeiling", {
                        mode: modeLabel(system.effectiveCeiling),
                      })}`
                    : ""}
                </dd>
              </div>
              <div className="col" style={{ gap: 4 }}>
                <dt className="sm mu">{t("systemDetail.connection.snapshot")}</dt>
                <dd style={{ margin: 0 }}>
                  <SnapshotData
                    snapshotAt={system.snapshotAt}
                    snapshotMissing={system.snapshotMissing}
                    isRefreshing={isRefreshing}
                    errorCode={refreshError}
                    refreshAriaLabel={`${t("systems.refreshSnapshot")}: ${system.name}`}
                    onRefresh={handleRefreshSnapshot}
                  />
                </dd>
              </div>
              <div className="col" style={{ gap: 4 }}>
                <dt className="sm mu">{t("systemDetail.connection.check")}</dt>
                <dd style={{ margin: 0 }}>{renderCheckStatus()}</dd>
              </div>
            </dl>
            <PanelFooter note={t("systemDetail.connection.footerNote")} />
          </Panel>
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(pendingLastOwner)}
        onOpenChange={(open) => {
          if (!open) setPendingLastOwner(null);
        }}
        intent="destructive"
        title={t("systemDetail.owners.lastDialogTitle", { system: system.name })}
        description={
          unownedWithoutSystemCount > 0
            ? t("systemDetail.owners.lastDialogBody", { count: unownedWithoutSystemCount })
            : t("systemDetail.owners.lastDialogBodyZero")
        }
        confirmLabel={
          pendingLastOwner
            ? t("systemDetail.owners.lastDialogConfirm", { person: pendingLastOwner.fullName })
            : t("common.remove")
        }
        cancelLabel={t("common.keep")}
        onConfirm={() => {
          if (pendingLastOwner) {
            executeRemoveOwner(pendingLastOwner);
            setPendingLastOwner(null);
          }
        }}
      />
    </div>
  );
}
