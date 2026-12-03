import { Field as BaseField } from "@base-ui/react/field";
import type { ComponentPropsWithoutRef } from "react";

export interface TextAreaFieldProps
  extends Omit<ComponentPropsWithoutRef<"textarea">, "className"> {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  boxClassName?: string;
  textareaClassName?: string;
}

export function TextAreaField({
  label,
  hint,
  error,
  readOnly = false,
  className,
  boxClassName,
  textareaClassName,
  id,
  rows = 3,
  ...textareaProps
}: TextAreaFieldProps) {
  const invalid = Boolean(error);
  const defaultBoxClasses = ["fld", "ta", invalid ? "bad" : "", readOnly ? "ro" : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <BaseField.Root
      invalid={invalid}
      className={["gap-ui-4", ["col", className ?? ""].filter(Boolean).join(" ")]
        .filter(Boolean)
        .join(" ")}
    >
      <BaseField.Label className="lab" htmlFor={id}>
        {label}
      </BaseField.Label>
      <div className={boxClassName ?? defaultBoxClasses}>
        <textarea
          id={id}
          rows={rows}
          readOnly={readOnly}
          className={textareaClassName}
          {...textareaProps}
        />
      </div>
      {error ? (
        <BaseField.Error className="hint err-tx" match>
          {error}
        </BaseField.Error>
      ) : hint ? (
        <BaseField.Description className="hint">{hint}</BaseField.Description>
      ) : null}
    </BaseField.Root>
  );
}
