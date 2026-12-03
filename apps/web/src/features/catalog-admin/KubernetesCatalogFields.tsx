import { kubernetesConnectionSchema, scopedNamespace } from "@dopusk/connector-kubernetes/schema";
import type { SnapshotObject } from "@dopusk/contract";
import { SelectField, TextField } from "@dopusk/ui";
import { useI18n } from "../../lib/i18n";

interface KubernetesCatalogFieldsProps {
  idPrefix: string;
  connection: Record<string, unknown> | undefined;
  snapshotObjects: readonly SnapshotObject[];
  isLoadingObjects: boolean;
  namespaceLocked: boolean;
  object: string;
  level: string;
  maxLevel: string;
  objectError?: string;
  levelError?: string;
  maxLevelError?: string;
  onObjectChange: (object: string) => void;
  onLevelChange: (level: string) => void;
  onMaxLevelChange: (level: string) => void;
}

export function KubernetesCatalogFields({
  idPrefix,
  connection,
  snapshotObjects,
  isLoadingObjects,
  namespaceLocked,
  object,
  level,
  maxLevel,
  objectError,
  levelError,
  maxLevelError,
  onObjectChange,
  onLevelChange,
  onMaxLevelChange,
}: KubernetesCatalogFieldsProps) {
  const { t } = useI18n();
  const parsed = kubernetesConnectionSchema.safeParse(connection);
  const config = parsed.success ? parsed.data : undefined;
  const namespaces = snapshotObjects.flatMap(({ kind, externalId, forbidden }) => {
    if (!config || kind !== "group" || forbidden) return [];
    const namespace = scopedNamespace(externalId, config);
    return namespace ? [{ value: namespace, label: namespace }] : [];
  });
  const namespaceLabel = object.replace(/^ns:/, "");
  const levelOptions = (config?.levels ?? []).map((value) => ({ value, label: value }));
  const defaultIndex = levelOptions.findIndex(({ value }) => value === level);
  const maxIndex = levelOptions.findIndex(({ value }) => value === maxLevel);
  const defaultOptions = maxIndex < 0 ? levelOptions : levelOptions.slice(0, maxIndex + 1);

  return (
    <div className="col gap-ui-16">
      {namespaceLocked || namespaces.length === 0 ? (
        <TextField
          id={`${idPrefix}-kubernetes-namespace`}
          label={t("catalogAdmin.form.kubernetesNamespace")}
          value={namespaceLabel}
          readOnly
          error={objectError}
          hint={
            namespaceLocked
              ? t("catalogAdmin.form.kubernetesNamespaceLocked")
              : isLoadingObjects
                ? t("catalogAdmin.form.kubernetesNamespacesLoading")
                : t("catalogAdmin.form.kubernetesNamespacesEmpty")
          }
        />
      ) : (
        <SelectField
          id={`${idPrefix}-kubernetes-namespace`}
          label={t("catalogAdmin.form.kubernetesNamespace")}
          value={namespaceLabel}
          options={[
            { value: "", label: t("catalogAdmin.form.kubernetesNamespacePick") },
            ...namespaces,
          ]}
          onValueChange={(namespace) => onObjectChange(namespace ? `ns:${namespace}` : "")}
          error={objectError}
        />
      )}
      <SelectField
        id={`${idPrefix}-kubernetes-level`}
        label={t("common.defaultAccessLevel")}
        value={level}
        options={[
          { value: "", label: t("catalogAdmin.form.kubernetesLevelPick") },
          ...defaultOptions,
        ]}
        onValueChange={onLevelChange}
        error={levelError}
      />
      <SelectField
        id={`${idPrefix}-kubernetes-max-level`}
        label={t("common.maxAccessLevel")}
        value={maxLevel}
        options={[
          { value: "", label: t("common.defaultAccessLevelOnly") },
          ...levelOptions.slice(Math.max(0, defaultIndex)),
        ]}
        onValueChange={onMaxLevelChange}
        error={maxLevelError}
      />
    </div>
  );
}
