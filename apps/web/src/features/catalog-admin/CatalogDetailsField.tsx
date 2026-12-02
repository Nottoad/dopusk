import { Button, TextAreaField } from "@dopusk/ui";
import { useState } from "react";
import { useI18n } from "../../lib/i18n";
import { SafeMarkdown } from "../../lib/markdown/SafeMarkdown";

export function CatalogDetailsField({
  id,
  value,
  error,
  onChange,
  onBlur,
}: {
  id: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const { t } = useI18n();
  const [preview, setPreview] = useState(false);

  return (
    <div className="col gap-2">
      {preview ? (
        <div className="col gap-1">
          <span className="lab">{t("catalogAdmin.form.detailsPreview")}</span>
          {value.trim() ? (
            <SafeMarkdown text={value} />
          ) : (
            <p className="hint">{t("catalogAdmin.form.detailsEmpty")}</p>
          )}
          {error ? (
            <p className="hint err-tx" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : (
        <TextAreaField
          id={id}
          label={t("catalogAdmin.form.details")}
          hint={t("catalogAdmin.form.detailsHint")}
          error={error}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          rows={6}
          maxLength={4000}
        />
      )}
      <span>
        <Button type="button" variant="secondary" size="sm" onClick={() => setPreview(!preview)}>
          {t(preview ? "catalogAdmin.form.detailsEdit" : "catalogAdmin.form.detailsPreview")}
        </Button>
      </span>
    </div>
  );
}
