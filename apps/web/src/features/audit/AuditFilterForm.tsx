import type { ActorKind, AuditAction, AuditObjectType } from "@dopusk/contract";
import { selectPlural } from "@dopusk/i18n";
import {
  Button,
  DateField,
  SearchIcon,
  SelectField,
  type SelectOption,
  SlideDrawer,
  Tag,
  TextField,
  XIcon,
} from "@dopusk/ui";
import { useForm } from "@tanstack/react-form";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { useI18n } from "../../lib/i18n";
import {
  type AuditPeriod,
  type AuditSearch,
  countActiveSheetFilters,
  FILTERABLE_AUDIT_ACTIONS,
  FILTERABLE_OBJECT_TYPES,
  hasNonDefaultAuditFilters,
  resolveAuditActionLabel,
  resolveAuditObjectTypeLabel,
  resolveEffectivePeriod,
} from "./auditFormat";

const ALL_OPTION = "__all__";
const DEBOUNCE_MS = 250;

interface FilterFormValues {
  period: AuditPeriod;
  from: string;
  to: string;
  actor: string;
  actorKind: string;
  action: string;
  objectType: string;
  objectId: string;
}

function searchToFormValues(search: AuditSearch): FilterFormValues {
  return {
    period: resolveEffectivePeriod(search),
    from: search.from ?? "",
    to: search.to ?? "",
    actor: search.actor ?? "",
    actorKind: search.actorKind ?? ALL_OPTION,
    action: search.action ?? ALL_OPTION,
    objectType: search.objectType ?? ALL_OPTION,
    objectId: search.objectId !== undefined ? String(search.objectId) : "",
  };
}

function formValuesToSearch(
  values: FilterFormValues,
  correlationId: string | undefined,
): AuditSearch {
  const trimmedActor = values.actor.trim();
  const trimmedObjectId = values.objectId.trim();
  const parsedObjectId =
    trimmedObjectId.length > 0 && /^\d+$/.test(trimmedObjectId)
      ? Number(trimmedObjectId)
      : undefined;

  return {
    period: values.period === "7d" && !correlationId ? undefined : values.period,
    from: values.period === "custom" && values.from ? values.from : undefined,
    to: values.period === "custom" && values.to ? values.to : undefined,
    actor: trimmedActor.length > 0 ? trimmedActor : undefined,
    actorKind: values.actorKind !== ALL_OPTION ? (values.actorKind as ActorKind) : undefined,
    action: values.action !== ALL_OPTION ? (values.action as AuditAction) : undefined,
    objectType:
      values.objectType !== ALL_OPTION ? (values.objectType as AuditObjectType) : undefined,
    objectId:
      parsedObjectId !== undefined && Number.isInteger(parsedObjectId) && parsedObjectId > 0
        ? parsedObjectId
        : undefined,
    correlationId,
  };
}

export interface AuditFilterFormProps {
  search: AuditSearch;
  loadedCount: number;
  isLoading: boolean;
  onSearchChange: (next: AuditSearch, options?: { replace?: boolean }) => void;
  onReset: () => void;
}

export function AuditFilterForm({
  search,
  loadedCount,
  isLoading,
  onSearchChange,
  onReset,
}: AuditFilterFormProps) {
  const { t, locale } = useI18n();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [formValues, setFormValues] = useState<FilterFormValues>(() => searchToFormValues(search));
  const [sheetValues, setSheetValues] = useState<FilterFormValues>(() =>
    searchToFormValues(search),
  );
  const latestValuesRef = useRef<FilterFormValues>(formValues);
  const debounceRef = useRef<number | null>(null);

  const updateFormValues = useCallback((next: FilterFormValues) => {
    latestValuesRef.current = next;
    setFormValues(next);
  }, []);

  const cancelPendingDebounce = useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  const filterZodSchema = useMemo(
    () =>
      z
        .object({
          period: z.enum(["24h", "7d", "30d", "all", "custom"]),
          from: z.string(),
          to: z.string(),
          actor: z.string(),
          actorKind: z.string(),
          action: z.string(),
          objectType: z.string(),
          objectId: z.string().refine(
            (val) => {
              const trimmed = val.trim();
              if (!trimmed) return true;
              if (!/^\d+$/.test(trimmed)) return false;
              const n = Number(trimmed);
              return Number.isInteger(n) && n > 0;
            },
            { message: t("audit.filter.objectIdError") },
          ),
        })
        .superRefine((val, ctx) => {
          if (val.period === "custom" && val.from && val.to && val.from > val.to) {
            ctx.addIssue({
              code: "custom",
              path: ["to"],
              message: t("audit.filter.dateRangeError"),
            });
          }
        }),
    [t],
  );

  const validateValues = (values: FilterFormValues) => {
    const parsed = filterZodSchema.safeParse(values);
    if (parsed.success) return undefined;
    const fields: Partial<Record<keyof FilterFormValues, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof FilterFormValues | undefined;
      if (key && !fields[key]) {
        fields[key] = issue.message;
      }
    }
    return { fields };
  };

  const form = useForm({
    defaultValues: searchToFormValues(search),
    validators: {
      onChange: ({ value }) => validateValues(value),
      onSubmit: ({ value }) => validateValues(value),
    },
    onSubmit: async ({ value }) => {
      cancelPendingDebounce();
      if (filterZodSchema.safeParse(value).success) {
        onSearchChange(formValuesToSearch(value, search.correlationId), { replace: true });
      }
    },
  });

  const sheetForm = useForm({
    defaultValues: searchToFormValues(search),
    validators: {
      onChange: ({ value }) => validateValues(value),
      onSubmit: ({ value }) => validateValues(value),
    },
    onSubmit: async ({ value }) => {
      if (!filterZodSchema.safeParse(value).success) return;
      cancelPendingDebounce();
      onSearchChange(formValuesToSearch(value, search.correlationId));
      setSheetOpen(false);
    },
  });

  // Keep form synced when URL search changes externally (e.g., reset, back/forward, correlation click)
  useEffect(() => {
    cancelPendingDebounce();
    const next = searchToFormValues(search);
    updateFormValues(next);
    form.reset(next);
  }, [search, form, cancelPendingDebounce, updateFormValues]);

  useEffect(() => {
    return () => {
      cancelPendingDebounce();
    };
  }, [cancelPendingDebounce]);

  const periodOptions = useMemo<SelectOption<AuditPeriod>[]>(
    () => [
      { value: "24h", label: t("audit.filter.period24h") },
      { value: "7d", label: t("audit.filter.period7d") },
      { value: "30d", label: t("audit.filter.period30d") },
      { value: "all", label: t("audit.filter.periodAll") },
      { value: "custom", label: t("audit.filter.periodCustom") },
    ],
    [t],
  );

  const actorKindOptions = useMemo<SelectOption[]>(
    () => [
      { value: ALL_OPTION, label: t("audit.filter.actorKindAll") },
      { value: "user", label: t("audit.filter.actorKindUser") },
      { value: "agent", label: t("audit.filter.actorKindAgent") },
      { value: "system", label: t("audit.filter.actorKindSystem") },
    ],
    [t],
  );

  const actionOptions = useMemo<SelectOption[]>(() => {
    const base = FILTERABLE_AUDIT_ACTIONS.map((action) => ({
      value: action,
      label: resolveAuditActionLabel(action, t),
    }));
    if (search.action && !FILTERABLE_AUDIT_ACTIONS.includes(search.action)) {
      base.unshift({
        value: search.action,
        label: resolveAuditActionLabel(search.action, t),
      });
    }
    return [{ value: ALL_OPTION, label: t("audit.filter.allActions") }, ...base];
  }, [search.action, t]);

  const objectTypeOptions = useMemo<SelectOption[]>(() => {
    const base = FILTERABLE_OBJECT_TYPES.map((objType) => ({
      value: objType,
      label: resolveAuditObjectTypeLabel(objType, t),
    }));
    if (search.objectType && !FILTERABLE_OBJECT_TYPES.includes(search.objectType)) {
      base.unshift({
        value: search.objectType,
        label: resolveAuditObjectTypeLabel(search.objectType, t),
      });
    }
    return [{ value: ALL_OPTION, label: t("audit.filter.allObjects") }, ...base];
  }, [search.objectType, t]);

  const applyImmediately = (nextValues: FilterFormValues, replace = false) => {
    cancelPendingDebounce();
    updateFormValues(nextValues);
    if (filterZodSchema.safeParse(nextValues).success) {
      onSearchChange(formValuesToSearch(nextValues, search.correlationId), { replace });
    }
  };

  const applyDebounced = (nextValues: FilterFormValues) => {
    updateFormValues(nextValues);
    cancelPendingDebounce();
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      if (filterZodSchema.safeParse(nextValues).success) {
        onSearchChange(formValuesToSearch(nextValues, search.correlationId), { replace: true });
      }
    }, DEBOUNCE_MS);
  };

  const handleReset = () => {
    cancelPendingDebounce();
    onReset();
  };

  const handleOpenSheet = () => {
    const initial = searchToFormValues(search);
    setSheetValues(initial);
    sheetForm.reset(initial);
    setSheetOpen(true);
  };

  const currentFormValues = searchToFormValues(search);
  const isSheetDirty =
    sheetValues.period !== currentFormValues.period ||
    (sheetValues.period === "custom" &&
      (sheetValues.from !== currentFormValues.from || sheetValues.to !== currentFormValues.to)) ||
    sheetValues.actor.trim() !== currentFormValues.actor.trim() ||
    sheetValues.actorKind !== currentFormValues.actorKind ||
    sheetValues.action !== currentFormValues.action ||
    sheetValues.objectType !== currentFormValues.objectType ||
    sheetValues.objectId.trim() !== currentFormValues.objectId.trim();

  const sheetApplyLabel =
    isLoading || isSheetDirty || loadedCount === 0
      ? t("audit.sheetApplyDefault")
      : selectPlural(loadedCount, locale, {
          one: t("audit.sheetApplyOne", { count: loadedCount }),
          few: t("audit.sheetApplyFew", { count: loadedCount }),
          other: t("audit.sheetApplyOther", { count: loadedCount }),
        });

  const hasNonDefault = hasNonDefaultAuditFilters(search);
  const mobileSheetCount = countActiveSheetFilters(search);
  const mobileFilterLabel =
    mobileSheetCount > 0
      ? t("audit.filtersActiveCount", { count: mobileSheetCount })
      : t("audit.filters");

  return (
    <>
      <form
        className="d-only"
        style={{ width: "100%" }}
        aria-label={t("audit.filtersAria")}
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <div className="acts" style={{ alignItems: "flex-start" }}>
          <form.Field name="period">
            {(field) => (
              <SelectField
                id="audit-filter-period"
                compact
                label={t("audit.filter.period")}
                options={periodOptions}
                value={field.state.value}
                onValueChange={(nextPeriod) => {
                  field.handleChange(nextPeriod);
                  const nextValues: FilterFormValues = {
                    ...latestValuesRef.current,
                    period: nextPeriod,
                  };
                  applyImmediately(nextValues);
                }}
              />
            )}
          </form.Field>

          {formValues.period === "custom" ? (
            <>
              <form.Field name="from">
                {(field) => (
                  <DateField
                    id="audit-filter-from"
                    compact
                    label={t("audit.filter.from")}
                    value={field.state.value}
                    max={formValues.to || undefined}
                    onChange={(e) => {
                      const val = e.target.value;
                      field.handleChange(val);
                      applyImmediately({ ...latestValuesRef.current, from: val }, true);
                    }}
                  />
                )}
              </form.Field>
              <form.Field name="to">
                {(field) => (
                  <DateField
                    id="audit-filter-to"
                    compact
                    label={t("audit.filter.to")}
                    value={field.state.value}
                    min={formValues.from || undefined}
                    error={field.state.meta.errors[0]}
                    onChange={(e) => {
                      const val = e.target.value;
                      field.handleChange(val);
                      applyImmediately({ ...latestValuesRef.current, to: val }, true);
                    }}
                  />
                )}
              </form.Field>
            </>
          ) : null}

          <form.Field name="actor">
            {(field) => (
              <TextField
                id="audit-filter-actor"
                compact
                type="search"
                label={t("audit.filter.actor")}
                placeholder={t("audit.filter.actorPlaceholder")}
                aria-label={t("audit.filter.actorAria")}
                value={field.state.value}
                onChange={(e) => {
                  const val = e.target.value;
                  field.handleChange(val);
                  applyDebounced({ ...latestValuesRef.current, actor: val });
                }}
              />
            )}
          </form.Field>

          <form.Field name="actorKind">
            {(field) => (
              <SelectField
                id="audit-filter-actor-kind"
                compact
                label={t("audit.filter.actorKind")}
                options={actorKindOptions}
                value={field.state.value}
                onValueChange={(nextKind) => {
                  field.handleChange(nextKind);
                  applyImmediately({ ...latestValuesRef.current, actorKind: nextKind });
                }}
              />
            )}
          </form.Field>

          <form.Field name="action">
            {(field) => (
              <SelectField
                id="audit-filter-action"
                compact
                label={t("audit.filter.action")}
                options={actionOptions}
                value={field.state.value}
                onValueChange={(nextAction) => {
                  field.handleChange(nextAction);
                  applyImmediately({ ...latestValuesRef.current, action: nextAction });
                }}
              />
            )}
          </form.Field>

          <form.Field name="objectType">
            {(field) => (
              <SelectField
                id="audit-filter-object-type"
                compact
                label={t("audit.filter.objectType")}
                options={objectTypeOptions}
                value={field.state.value}
                onValueChange={(nextType) => {
                  field.handleChange(nextType);
                  applyImmediately({ ...latestValuesRef.current, objectType: nextType });
                }}
              />
            )}
          </form.Field>

          <form.Field name="objectId">
            {(field) => (
              <TextField
                id="audit-filter-object-id"
                compact
                inputMode="numeric"
                label={t("audit.filter.objectId")}
                placeholder={t("audit.filter.objectIdPlaceholder")}
                value={field.state.value}
                error={field.state.meta.errors[0]}
                onChange={(e) => {
                  const val = e.target.value;
                  field.handleChange(val);
                  applyDebounced({ ...latestValuesRef.current, objectId: val });
                }}
              />
            )}
          </form.Field>
        </div>
      </form>

      <div className="m-flex acts" style={{ width: "100%" }}>
        <div className="fld c" style={{ flex: "1 1 0", minWidth: 0 }}>
          <SearchIcon />
          <input
            type="search"
            value={formValues.actor}
            aria-label={t("audit.filter.actorAria")}
            placeholder={t("audit.filter.actorPlaceholder")}
            onChange={(e) => {
              const val = e.target.value;
              form.setFieldValue("actor", val);
              applyDebounced({ ...latestValuesRef.current, actor: val });
            }}
          />
        </div>
        <Button variant="secondary" size="sm" onClick={handleOpenSheet}>
          {mobileFilterLabel}
        </Button>
      </div>

      {search.correlationId || hasNonDefault ? (
        <div className="acts" style={{ width: "100%", alignItems: "center" }}>
          {search.correlationId ? (
            <div className="row" style={{ gap: 8 }}>
              <Tag tone="now">
                {t("audit.filter.correlationActive", {
                  id: search.correlationId.slice(0, 8),
                })}
              </Tag>
              <Button
                variant="tertiary"
                size="sm"
                iconOnly
                aria-label={t("audit.filter.clearCorrelation")}
                onClick={() => {
                  cancelPendingDebounce();
                  onSearchChange({
                    ...search,
                    correlationId: undefined,
                    period: search.period === "all" ? undefined : search.period,
                  });
                }}
              >
                <XIcon />
              </Button>
            </div>
          ) : null}
          <span className="sp" />
          {hasNonDefault ? (
            <Button variant="tertiary" size="sm" onClick={handleReset}>
              {t("common.resetFilters")}
            </Button>
          ) : null}
        </div>
      ) : null}

      <SlideDrawer
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={t("audit.filters")}
        closeLabel={t("common.close")}
        footer={
          <div className="col" style={{ gap: 8 }}>
            <Button
              variant="primary"
              size="lg"
              onClick={() => {
                void sheetForm.handleSubmit();
              }}
            >
              {sheetApplyLabel}
            </Button>
            <Button
              variant="tertiary"
              size="md"
              onClick={() => {
                handleReset();
                setSheetOpen(false);
              }}
            >
              {t("common.resetFilters")}
            </Button>
          </div>
        }
      >
        <form
          className="col"
          style={{ gap: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            void sheetForm.handleSubmit();
          }}
        >
          <sheetForm.Field name="period">
            {(field) => (
              <SelectField
                id="audit-sheet-period"
                label={t("audit.filter.period")}
                options={periodOptions}
                value={field.state.value}
                onValueChange={(nextPeriod) => {
                  field.handleChange(nextPeriod);
                  setSheetValues((prev) => ({ ...prev, period: nextPeriod }));
                }}
              />
            )}
          </sheetForm.Field>

          {sheetValues.period === "custom" ? (
            <>
              <sheetForm.Field name="from">
                {(field) => (
                  <DateField
                    id="audit-sheet-from"
                    label={t("audit.filter.from")}
                    value={field.state.value}
                    max={sheetValues.to || undefined}
                    onChange={(e) => {
                      const val = e.target.value;
                      field.handleChange(val);
                      setSheetValues((prev) => ({ ...prev, from: val }));
                    }}
                  />
                )}
              </sheetForm.Field>
              <sheetForm.Field name="to">
                {(field) => (
                  <DateField
                    id="audit-sheet-to"
                    label={t("audit.filter.to")}
                    value={field.state.value}
                    min={sheetValues.from || undefined}
                    error={field.state.meta.errors[0]}
                    onChange={(e) => {
                      const val = e.target.value;
                      field.handleChange(val);
                      setSheetValues((prev) => ({ ...prev, to: val }));
                    }}
                  />
                )}
              </sheetForm.Field>
            </>
          ) : null}

          <sheetForm.Field name="actor">
            {(field) => (
              <TextField
                id="audit-sheet-actor"
                type="search"
                label={t("audit.filter.actor")}
                placeholder={t("audit.filter.actorPlaceholder")}
                value={field.state.value}
                onChange={(e) => {
                  const val = e.target.value;
                  field.handleChange(val);
                  setSheetValues((prev) => ({ ...prev, actor: val }));
                }}
              />
            )}
          </sheetForm.Field>

          <sheetForm.Field name="actorKind">
            {(field) => (
              <SelectField
                id="audit-sheet-actor-kind"
                label={t("audit.filter.actorKind")}
                options={actorKindOptions}
                value={field.state.value}
                onValueChange={(nextKind) => {
                  field.handleChange(nextKind);
                  setSheetValues((prev) => ({ ...prev, actorKind: nextKind }));
                }}
              />
            )}
          </sheetForm.Field>

          <sheetForm.Field name="action">
            {(field) => (
              <SelectField
                id="audit-sheet-action"
                label={t("audit.filter.action")}
                options={actionOptions}
                value={field.state.value}
                onValueChange={(nextAction) => {
                  field.handleChange(nextAction);
                  setSheetValues((prev) => ({ ...prev, action: nextAction }));
                }}
              />
            )}
          </sheetForm.Field>

          <sheetForm.Field name="objectType">
            {(field) => (
              <SelectField
                id="audit-sheet-object-type"
                label={t("audit.filter.objectType")}
                options={objectTypeOptions}
                value={field.state.value}
                onValueChange={(nextType) => {
                  field.handleChange(nextType);
                  setSheetValues((prev) => ({ ...prev, objectType: nextType }));
                }}
              />
            )}
          </sheetForm.Field>

          <sheetForm.Field name="objectId">
            {(field) => (
              <TextField
                id="audit-sheet-object-id"
                inputMode="numeric"
                label={t("audit.filter.objectId")}
                placeholder={t("audit.filter.objectIdPlaceholder")}
                value={field.state.value}
                error={field.state.meta.errors[0]}
                onChange={(e) => {
                  const val = e.target.value;
                  field.handleChange(val);
                  setSheetValues((prev) => ({ ...prev, objectId: val }));
                }}
              />
            )}
          </sheetForm.Field>
        </form>
      </SlideDrawer>
    </>
  );
}
