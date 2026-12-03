import {
  type AdminSystemSummary,
  type ConnectorErrorReason,
  gitlabImportAccessLevelSchema,
  type ImportGroupPreviewItem,
  type ImportGroupsApplyResponse,
  type OutboxStatus,
} from "@dopusk/contract";
import { formatNumber, selectPlural } from "@dopusk/i18n";
import {
  Button,
  Checkbox,
  EmptyState,
  GroupHeader,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  PillGroup,
  SearchIcon,
  SkeletonRows,
  SystemMark,
  useToast,
} from "@dopusk/ui";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  adminCatalogQueryOptions,
  adminKeys,
  catalogKeys,
  importGroupsApplyMutationOptions,
  importGroupsPreviewQueryOptions,
} from "../../services";
import { TableMeta } from "../lists/TableMeta";
import { accessLevelLabel } from "../request-form/accessLevel";
import { BlockErrorState, LostConnectionBanner } from "../shell/StateScreens";
import { SnapshotData } from "../snapshot/SnapshotData";
import {
  type ImportGroupState,
  type ImportGroupStateFilter,
  type ImportSearchParams,
  isGroupSelectable,
  NumericCell,
  normalizeSnapshotAt,
  renderGroupSkipReason,
  renderGroupState,
  SnapshotRefreshStatus,
  TableCheckbox,
} from "./CatalogImportShared";

export interface CatalogImportGroupsStepProps {
  systems: readonly AdminSystemSummary[];
  selectedSystemCode: string;
  search: ImportSearchParams;
  onSearchChange: (next: Partial<ImportSearchParams>, replace?: boolean) => void;
  isRefreshingSnapshot: boolean;
  refreshErrorCode: ConnectorErrorReason | null;
  refreshJobStatus: OutboxStatus | null;
  onRefreshSnapshot: () => void;
  onGroupsImported: (payload: {
    systemCode: string;
    systemName: string;
    report: ImportGroupsApplyResponse;
    entitlementIds: number[];
    entitlementNames: Record<number, string>;
  }) => void;
}

const groupsTableFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof groupsTableFeatures, ImportGroupPreviewItem>();

const STATE_ORDER: readonly ImportGroupState[] = ["new", "exists", "excluded"];

export function CatalogImportGroupsStep({
  systems,
  selectedSystemCode,
  search,
  onSearchChange,
  isRefreshingSnapshot,
  refreshErrorCode,
  refreshJobStatus,
  onRefreshSnapshot,
  onGroupsImported,
}: CatalogImportGroupsStepProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const selectedSystem = systems.find((s) => s.code === selectedSystemCode) ?? systems[0];

  const previewQuery = useQuery({
    ...importGroupsPreviewQueryOptions({ system: selectedSystemCode }),
    enabled: Boolean(selectedSystemCode),
  });

  const applyMutation = useMutation(importGroupsApplyMutationOptions());

  const [formError, setFormError] = useState<string | null>(null);
  const initializedKeyRef = useRef<string | null>(null);

  const groupsFormSchema = useMemo(
    () =>
      z.object({
        paths: z.array(z.string().min(1)).min(1, t("catalogImport.err.selectGroups")),
      }),
    [t],
  );

  const form = useForm({
    defaultValues: {
      paths: [] as string[],
      accessLevels: {} as Record<string, string>,
    },
    onSubmit: async ({ value }) => {
      setFormError(null);
      const parsed = groupsFormSchema.safeParse(value);
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? t("catalogImport.err.selectGroups"));
        return;
      }

      const selectedPaths = new Set(parsed.data.paths);
      const accessLevels: Record<string, string> = {};
      for (const group of previewQuery.data?.groups ?? []) {
        if (
          group.state !== "new" ||
          group.suggestedAccessLevel === undefined ||
          !selectedPaths.has(group.path)
        ) {
          continue;
        }
        const level = value.accessLevels[group.path] ?? group.suggestedAccessLevel;
        if (level === null) {
          setFormError(t("catalogImport.err.selectAccessLevels"));
          return;
        }
        accessLevels[group.path] = level;
      }

      try {
        const report = await applyMutation.mutateAsync({
          system: selectedSystemCode,
          paths: parsed.data.paths,
          ...(Object.keys(accessLevels).length > 0 ? { accessLevels } : {}),
        });

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: catalogKeys.all }),
          queryClient.invalidateQueries({
            queryKey: adminKeys.importGroupsPreview({ system: selectedSystemCode }),
          }),
        ]);

        const disappearedSet = new Set(report.disappeared);
        const requestedPaths = new Set(
          parsed.data.paths.filter((path) => !disappearedSet.has(path)),
        );
        const entitlementIds: number[] = [];
        const entitlementNames: Record<number, string> = {};

        if (requestedPaths.size > 0) {
          let cursor: string | undefined;
          const seenCursors = new Set<string>();
          while (entitlementIds.length < requestedPaths.size) {
            const catalogData = await queryClient.fetchQuery(
              adminCatalogQueryOptions({
                system: selectedSystemCode,
                retired: false,
                limit: 100,
                ...(cursor ? { cursor } : {}),
              }),
            );
            for (const item of catalogData.items) {
              if (
                !item.retired &&
                requestedPaths.has(item.externalObject) &&
                !(item.id in entitlementNames)
              ) {
                entitlementIds.push(item.id);
                entitlementNames[item.id] = item.name;
              }
            }
            if (!catalogData.nextCursor || seenCursors.has(catalogData.nextCursor)) {
              break;
            }
            seenCursors.add(catalogData.nextCursor);
            cursor = catalogData.nextCursor;
          }
        }

        toast.showSuccess(
          t("catalogImport.toast.groupsImported", {
            created: report.created,
            skipped: report.skipped,
          }),
        );

        onGroupsImported({
          systemCode: selectedSystemCode,
          systemName: selectedSystem?.name ?? selectedSystemCode,
          report,
          entitlementIds,
          entitlementNames,
        });
      } catch (err) {
        setFormError(getErrorDisplay(err, locale).description);
      }
    },
  });

  const preview = previewQuery.data;
  const allGroups = preview?.groups ?? [];

  const selectablePaths = useMemo(
    () => allGroups.filter(isGroupSelectable).map((g) => g.path),
    [allGroups],
  );

  useEffect(() => {
    if (!preview || !selectedSystemCode) return;
    const groupsSignature = preview.groups
      .map((g) => `${g.path}:${g.state}:${g.skipReason ?? ""}`)
      .join("|");
    const initKey = `${selectedSystemCode}:${preview.snapshotAt ?? "missing"}:${groupsSignature}`;
    if (initializedKeyRef.current !== initKey) {
      initializedKeyRef.current = initKey;
      const defaultSelected = preview.groups
        .filter((g) => g.state === "new" && isGroupSelectable(g) && g.suggestedAccessLevel !== null)
        .map((g) => g.path);
      form.setFieldValue("paths", defaultSelected);
      form.setFieldValue("accessLevels", {});
      setFormError(null);
    }
  }, [form, preview, selectedSystemCode]);

  const queryText = (search.q ?? "").trim().toLowerCase();
  const stateFilter: ImportGroupStateFilter = search.state ?? "all";

  const filteredGroups = useMemo(
    () =>
      allGroups.filter((group) => {
        if (stateFilter !== "all" && group.state !== stateFilter) return false;
        if (queryText) {
          const matchesName = group.name.toLowerCase().includes(queryText);
          const matchesPath = group.path.toLowerCase().includes(queryText);
          const matchesRole = group.roles.some((r) => r.toLowerCase().includes(queryText));
          if (!matchesName && !matchesPath && !matchesRole) return false;
        }
        return true;
      }),
    [allGroups, queryText, stateFilter],
  );

  const visibleSelectablePaths = useMemo(
    () => filteredGroups.filter(isGroupSelectable).map((g) => g.path),
    [filteredGroups],
  );

  const hasActiveFilters = Boolean(search.q || (search.state && search.state !== "all"));

  return (
    <form.Subscribe selector={(s) => s.values}>
      {({ paths: selectedPaths, accessLevels }) => {
        const selectedSet = new Set(selectedPaths);
        const allVisibleSelected =
          visibleSelectablePaths.length > 0 &&
          visibleSelectablePaths.every((path) => selectedSet.has(path));

        const toggleAllVisible = () => {
          setFormError(null);
          if (allVisibleSelected) {
            const visibleSet = new Set(visibleSelectablePaths);
            form.setFieldValue(
              "paths",
              selectedPaths.filter((p) => !visibleSet.has(p)),
            );
            return;
          }
          const next = new Set(selectedPaths);
          for (const path of visibleSelectablePaths) {
            next.add(path);
          }
          form.setFieldValue("paths", Array.from(next));
        };

        const toggleOne = (path: string) => {
          setFormError(null);
          if (selectedSet.has(path)) {
            form.setFieldValue(
              "paths",
              selectedPaths.filter((p) => p !== path),
            );
          } else {
            form.setFieldValue("paths", [...selectedPaths, path]);
          }
        };

        return (
          <GroupsStepInner
            systems={systems}
            selectedSystem={selectedSystem}
            selectedSystemCode={selectedSystemCode}
            search={search}
            onSearchChange={onSearchChange}
            previewQuery={previewQuery}
            allGroups={allGroups}
            filteredGroups={filteredGroups}
            selectableCount={selectablePaths.length}
            selectedSet={selectedSet}
            allVisibleSelected={allVisibleSelected}
            visibleSelectableCount={visibleSelectablePaths.length}
            hasActiveFilters={hasActiveFilters}
            isRefreshingSnapshot={isRefreshingSnapshot}
            refreshErrorCode={refreshErrorCode}
            refreshJobStatus={refreshJobStatus}
            onRefreshSnapshot={onRefreshSnapshot}
            onToggleAllVisible={toggleAllVisible}
            onToggleOne={toggleOne}
            accessLevels={accessLevels}
            onAccessLevelChange={(path, level) => {
              setFormError(null);
              form.setFieldValue("accessLevels", (levels) => ({ ...levels, [path]: level }));
            }}
            formError={formError}
            isSubmitting={applyMutation.isPending}
            onSubmit={() => void form.handleSubmit()}
            locale={locale}
            t={t}
          />
        );
      }}
    </form.Subscribe>
  );
}

function GroupsStepInner({
  systems,
  selectedSystem,
  selectedSystemCode,
  search,
  onSearchChange,
  previewQuery,
  allGroups,
  filteredGroups,
  selectableCount,
  selectedSet,
  allVisibleSelected,
  visibleSelectableCount,
  hasActiveFilters,
  isRefreshingSnapshot,
  refreshErrorCode,
  refreshJobStatus,
  onRefreshSnapshot,
  onToggleAllVisible,
  onToggleOne,
  accessLevels,
  onAccessLevelChange,
  formError,
  isSubmitting,
  onSubmit,
  locale,
  t,
}: {
  systems: readonly AdminSystemSummary[];
  selectedSystem: AdminSystemSummary | undefined;
  selectedSystemCode: string;
  search: ImportSearchParams;
  onSearchChange: (next: Partial<ImportSearchParams>, replace?: boolean) => void;
  previewQuery: ReturnType<typeof useQuery<import("@dopusk/contract").ImportGroupsPreviewResponse>>;
  allGroups: readonly ImportGroupPreviewItem[];
  filteredGroups: readonly ImportGroupPreviewItem[];
  selectableCount: number;
  selectedSet: ReadonlySet<string>;
  allVisibleSelected: boolean;
  visibleSelectableCount: number;
  hasActiveFilters: boolean;
  isRefreshingSnapshot: boolean;
  refreshErrorCode: ConnectorErrorReason | null;
  refreshJobStatus: OutboxStatus | null;
  onRefreshSnapshot: () => void;
  onToggleAllVisible: () => void;
  onToggleOne: (path: string) => void;
  accessLevels: Readonly<Record<string, string>>;
  onAccessLevelChange: (path: string, level: string) => void;
  formError: string | null;
  isSubmitting: boolean;
  onSubmit: () => void;
  locale: ReturnType<typeof useI18n>["locale"];
  t: ReturnType<typeof useI18n>["t"];
}) {
  const isGitLab = selectedSystem?.type === "gitlab";
  const isKubernetes = selectedSystem?.type === "kubernetes";
  const showAccessLevels = isGitLab || isKubernetes;
  const rolesHeader = t(
    showAccessLevels ? "catalogImport.step1.colAccessLevel" : "catalogImport.step1.colRoles",
  );
  const renderAccessLevel = (item: ImportGroupPreviewItem) => {
    if (item.state !== "new" || item.suggestedAccessLevel === undefined) {
      return <span className="mu">—</span>;
    }
    const levels = item.accessLevels ?? (isGitLab ? gitlabImportAccessLevelSchema.options : []);
    return (
      <div className="fld c">
        <select
          aria-label={t("catalogImport.step1.accessLevelAria", { name: item.name })}
          value={accessLevels[item.path] ?? item.suggestedAccessLevel ?? ""}
          disabled={isSubmitting}
          onChange={(event) => {
            const level = event.currentTarget.value;
            if (levels.includes(level)) onAccessLevelChange(item.path, level);
          }}
        >
          <option value="" disabled>
            {t("catalogImport.step1.chooseAccessLevel")}
          </option>
          {levels.map((level) => (
            <option key={level} value={level}>
              {isGitLab ? accessLevelLabel(level, t) : level}
            </option>
          ))}
        </select>
      </div>
    );
  };
  const columns = useMemo(
    () => [
      columnHelper.display({
        id: "select",
        header: () => (
          <TableCheckbox
            checked={allVisibleSelected}
            disabled={visibleSelectableCount === 0}
            ariaLabel={t("catalogImport.step1.selectAllAria")}
            onToggle={onToggleAllVisible}
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          if (!isGroupSelectable(item)) {
            return null;
          }
          return (
            <TableCheckbox
              checked={selectedSet.has(item.path)}
              ariaLabel={t(
                isGitLab
                  ? "catalogImport.step1.selectGitLabRowAria"
                  : isKubernetes
                    ? "catalogImport.step2.selectRowAria"
                    : "catalogImport.step1.selectRowAria",
                { name: item.name },
              )}
              mobileLabel={t("catalogImport.selectRowLabel")}
              onToggle={() => onToggleOne(item.path)}
            />
          );
        },
      }),
      columnHelper.display({
        id: "group",
        header: () =>
          t(
            isGitLab
              ? "catalogImport.step1.colGitLabObject"
              : isKubernetes
                ? "catalogAdmin.form.kubernetesNamespace"
                : "catalogImport.step1.colGroup",
          ),
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="cell-cut">
              <div className="col min-w-0">
                <span className="b cut" title={item.name}>
                  {item.name}
                </span>
                <span className="sm mu mono cut" title={item.path}>
                  {item.path}
                </span>
                {item.warnings?.map((warning) => (
                  <span key={warning} className="sm text-warn">
                    {t(
                      warning === "nested_groups"
                        ? "catalogImport.warning.nested_groups"
                        : "catalogImport.warning.external_members",
                    )}
                  </span>
                ))}
              </div>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "state",
        header: () => t("catalogImport.step1.colState"),
        cell: ({ row }) => {
          const item = row.original;
          if (!item.skipReason) {
            return <div className="cell-wrap">{renderGroupState(item.state, t)}</div>;
          }
          return (
            <div className="col cell-wrap gap-ui-4">
              {renderGroupState(item.state, t)}
              {renderGroupSkipReason(item.skipReason, t)}
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "roles",
        header: () => rolesHeader,
        cell: ({ row }) => {
          const roles = row.original.roles;
          if (roles.length === 0) {
            return <span className="mu">—</span>;
          }
          const joined = roles.join(", ");
          return (
            <div className="cell-cut">
              <span className="mono cut" title={joined}>
                {joined}
              </span>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "members",
        header: () => t("catalogImport.step1.colMembers"),
        cell: ({ row }) => (
          <NumericCell
            label={t("catalogImport.step1.colMembers")}
            value={formatNumber(row.original.members, locale)}
          />
        ),
      }),
    ],
    [
      allVisibleSelected,
      isGitLab,
      isKubernetes,
      locale,
      onToggleAllVisible,
      onToggleOne,
      rolesHeader,
      selectedSet,
      t,
      visibleSelectableCount,
    ],
  );

  const table = useTable({
    features: groupsTableFeatures,
    columns,
    data: filteredGroups as ImportGroupPreviewItem[],
  });

  const groupedByState = useMemo(() => {
    if (filteredGroups.length < 7) return null;
    const byState = new Map<ImportGroupState, ImportGroupPreviewItem[]>();
    for (const state of STATE_ORDER) {
      byState.set(state, []);
    }
    for (const group of filteredGroups) {
      byState.get(group.state)?.push(group);
    }
    return STATE_ORDER.map((state) => ({
      state,
      rows: byState.get(state) ?? [],
    })).filter((g) => g.rows.length > 0);
  }, [filteredGroups]);

  const groupMeta = (state: ImportGroupState): { title: string; note: string } => {
    switch (state) {
      case "new":
        return {
          title: t("catalogImport.step1.filterNew"),
          note: t("catalogImport.step1.grpNewNote"),
        };
      case "exists":
        return {
          title: t("catalogImport.step1.filterExists"),
          note: t("catalogImport.step1.grpExistsNote"),
        };
      case "excluded":
        return {
          title: t("catalogImport.step1.filterExcluded"),
          note: t("catalogImport.step1.grpExcludedNote"),
        };
    }
  };

  const preview = previewQuery.data;
  const snapshotAt = normalizeSnapshotAt(preview?.snapshotAt ?? selectedSystem?.snapshotAt ?? null);
  const snapshotMissing = Boolean(preview?.snapshotMissing ?? selectedSystem?.snapshotMissing);
  const showJobProgress = isRefreshingSnapshot || refreshJobStatus === "failed";

  return (
    <>
      {previewQuery.isError && previewQuery.data ? (
        <LostConnectionBanner
          lastDataAt={previewQuery.dataUpdatedAt}
          onRetry={() => void previewQuery.refetch()}
        />
      ) : null}

      <Panel>
        <PanelHeader
          title={t(
            isGitLab
              ? "catalogImport.step1.gitLabPanelTitle"
              : isKubernetes
                ? "catalogImport.step1.kubernetesPanelTitle"
                : "catalogImport.step1.panelTitle",
          )}
          actions={
            <SnapshotData
              snapshotAt={snapshotAt}
              snapshotMissing={snapshotMissing}
              isRefreshing={isRefreshingSnapshot}
              errorCode={refreshErrorCode}
              refreshAriaLabel={`${t("common.refresh")}: ${selectedSystem?.name ?? selectedSystemCode}`}
              onRefresh={onRefreshSnapshot}
            />
          }
        />

        <PanelHeader tools>
          <div className="row gap-ui-8">
            {selectedSystem ? (
              <SystemMark
                name={selectedSystem.name}
                code={selectedSystem.code}
                mark={selectedSystem.mark}
                iconAt={selectedSystem.iconAt}
                size={24}
              />
            ) : null}
            <div className="fld c w-auto">
              <select
                id="catalog-import-system"
                aria-label={t("catalogAdmin.filterSystemAria")}
                value={selectedSystemCode}
                onChange={(e) =>
                  onSearchChange({
                    system: e.target.value || undefined,
                    q: undefined,
                    state: "all",
                  })
                }
              >
                {systems.map((sys) => (
                  <option key={sys.code} value={sys.code}>
                    {sys.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="fld c fld-filter">
            <SearchIcon />
            <input
              type="search"
              value={search.q ?? ""}
              aria-label={t("catalogImport.step1.searchAria")}
              placeholder={t("catalogImport.step1.searchPlaceholder")}
              onChange={(e) => onSearchChange({ q: e.target.value || undefined }, true)}
            />
          </div>

          <PillGroup
            label={t("catalogImport.step1.filterStateAria")}
            value={search.state}
            onValueChange={(nextState) => onSearchChange({ state: nextState })}
            options={[
              { value: "all", label: t("common.all") },
              { value: "new", label: t("catalogImport.step1.filterNew") },
              { value: "exists", label: t("catalogImport.step1.filterExists") },
              { value: "excluded", label: t("catalogImport.step1.filterExcluded") },
            ]}
          />
          {!snapshotMissing && filteredGroups.length > 0 ? (
            <div className="m-flex">
              <Checkbox
                id="catalog-import-step1-select-all-mobile"
                label={t("catalogImport.step1.selectAllAria")}
                checked={allVisibleSelected}
                disabled={visibleSelectableCount === 0}
                onCheckedChange={() => onToggleAllVisible()}
              />
            </div>
          ) : null}
          <span className="sp" />
        </PanelHeader>

        {showJobProgress && !snapshotMissing ? (
          <PanelBody pad>
            <SnapshotRefreshStatus
              status={refreshJobStatus ?? "queued"}
              errorCode={refreshErrorCode}
              onRetry={onRefreshSnapshot}
              retrying={isRefreshingSnapshot}
            />
          </PanelBody>
        ) : null}

        <PanelBody>
          {previewQuery.isLoading ? (
            <SkeletonRows rows={4} />
          ) : previewQuery.isError && !previewQuery.data ? (
            <BlockErrorState
              description={getErrorDisplay(previewQuery.error, locale).description}
              onRetry={() => void previewQuery.refetch()}
            />
          ) : snapshotMissing ? (
            <EmptyState
              variant="inline"
              title={t("catalogImport.snapshotMissingTitle")}
              description={t("catalogImport.snapshotMissingBody", {
                system: selectedSystem?.name ?? selectedSystemCode,
              })}
              action={
                <div className="col gap-ui-12">
                  <Button
                    variant="secondary"
                    size="sm"
                    busy={isRefreshingSnapshot}
                    busyLabel={t("common.sending")}
                    onClick={onRefreshSnapshot}
                  >
                    {t("common.refresh")}
                  </Button>
                  {showJobProgress ? (
                    <SnapshotRefreshStatus
                      status={refreshJobStatus ?? "queued"}
                      errorCode={refreshErrorCode}
                      onRetry={onRefreshSnapshot}
                      retrying={isRefreshingSnapshot}
                    />
                  ) : null}
                </div>
              }
            />
          ) : allGroups.length === 0 ? (
            <EmptyState
              art="empty"
              title={t("catalogImport.step1.emptyTitle")}
              description={t("catalogImport.step1.emptyBody")}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  busy={isRefreshingSnapshot}
                  busyLabel={t("common.sending")}
                  onClick={onRefreshSnapshot}
                >
                  {t("common.refresh")}
                </Button>
              }
            />
          ) : filteredGroups.length === 0 && hasActiveFilters ? (
            <EmptyState
              art="search"
              title={t("kit.state.searchTitle")}
              description={t("kit.state.searchBody")}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onSearchChange({ q: undefined, state: "all" })}
                >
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
                            header.id === "members"
                              ? "num col-p-low"
                              : header.id === "roles" && !showAccessLevels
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
                  {groupedByState
                    ? groupedByState.map((group, gIdx) => {
                        const meta = groupMeta(group.state);
                        const groupRowPaths = new Set(group.rows.map((r) => r.path));
                        const rowsForGroup = table
                          .getCoreRowModel()
                          .rows.filter((r) => groupRowPaths.has(r.original.path));
                        return (
                          <Fragment key={group.state}>
                            <tr className="grp-row">
                              <td colSpan={columns.length}>
                                <GroupHeader
                                  title={meta.title}
                                  count={group.rows.length}
                                  note={meta.note}
                                  first={gIdx === 0}
                                />
                              </td>
                            </tr>
                            {rowsForGroup.map((row) => (
                              <tr key={row.id}>
                                {row.getAllCells().map((cell) => {
                                  const colId = cell.column.id;
                                  const cls =
                                    colId === "members"
                                      ? "num col-p-low"
                                      : colId === "roles" && !showAccessLevels
                                        ? "col-p-med"
                                        : undefined;
                                  const label =
                                    colId === "state"
                                      ? t("catalogImport.step1.colState")
                                      : colId === "roles"
                                        ? rolesHeader
                                        : colId === "members"
                                          ? t("catalogImport.step1.colMembers")
                                          : undefined;
                                  return (
                                    <td
                                      key={cell.id}
                                      className={colId === "group" ? "col-main" : cls}
                                      data-label={label}
                                    >
                                      {colId === "roles" && showAccessLevels ? (
                                        renderAccessLevel(row.original)
                                      ) : (
                                        <table.FlexRender cell={cell} />
                                      )}
                                      {colId === "group" ? (
                                        <TableMeta
                                          low={[
                                            selectPlural(row.original.members, locale, {
                                              one: t("common.membersOne", {
                                                count: row.original.members,
                                              }),
                                              few: t("common.membersFew", {
                                                count: row.original.members,
                                              }),
                                              other: t("common.membersOther", {
                                                count: row.original.members,
                                              }),
                                            }),
                                          ]}
                                          med={
                                            row.original.roles.length
                                              ? [row.original.roles.join(", ")]
                                              : []
                                          }
                                        />
                                      ) : null}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </Fragment>
                        );
                      })
                    : table.getCoreRowModel().rows.map((row) => (
                        <tr key={row.id}>
                          {row.getAllCells().map((cell) => {
                            const colId = cell.column.id;
                            const cls =
                              colId === "members"
                                ? "num col-p-low"
                                : colId === "roles" && !showAccessLevels
                                  ? "col-p-med"
                                  : undefined;
                            const label =
                              colId === "state"
                                ? t("catalogImport.step1.colState")
                                : colId === "roles"
                                  ? rolesHeader
                                  : colId === "members"
                                    ? t("catalogImport.step1.colMembers")
                                    : undefined;
                            return (
                              <td
                                key={cell.id}
                                className={colId === "group" ? "col-main" : cls}
                                data-label={label}
                              >
                                {colId === "roles" && showAccessLevels ? (
                                  renderAccessLevel(row.original)
                                ) : (
                                  <table.FlexRender cell={cell} />
                                )}
                                {colId === "group" ? (
                                  <TableMeta
                                    low={[
                                      selectPlural(row.original.members, locale, {
                                        one: t("common.membersOne", {
                                          count: row.original.members,
                                        }),
                                        few: t("common.membersFew", {
                                          count: row.original.members,
                                        }),
                                        other: t("common.membersOther", {
                                          count: row.original.members,
                                        }),
                                      }),
                                    ]}
                                    med={
                                      row.original.roles.length
                                        ? [row.original.roles.join(", ")]
                                        : []
                                    }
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

        {allGroups.length > 0 && !snapshotMissing ? (
          <PanelFooter
            count={t("catalogImport.step1.selectionCount", {
              selected: selectedSet.size,
              total: selectableCount,
            })}
            note={t(
              showAccessLevels
                ? "catalogImport.step1.accessLevelFooterNote"
                : "catalogImport.step1.footerNote",
            )}
          />
        ) : null}
      </Panel>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <Panel>
          <div className="panel-b btns">
            <Button
              type="submit"
              variant="primary"
              size="md"
              busy={isSubmitting}
              busyLabel={t("common.sending")}
            >
              {t("catalogImport.step1.submit")}
            </Button>
            <Link to="/admin/catalog" className="btn t m">
              {t("common.cancel")}
            </Link>
            {formError ? (
              <span className="hint err-tx" role="alert">
                {formError}
              </span>
            ) : null}
          </div>
        </Panel>
      </form>
    </>
  );
}
