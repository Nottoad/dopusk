import { Field as BaseField } from "@base-ui/react/field";
import { Input as BaseInput } from "@base-ui/react/input";
import type { ComponentPropsWithoutRef } from "react";

export interface TextFieldProps
  extends Omit<ComponentPropsWithoutRef<"input">, "size" | "className"> {
  label: string;
  hint?: string;
  error?: string;
  compact?: boolean;
  className?: string;
}

export function TextField({
  label,
  hint,
  error,
  compact = false,
  readOnly = false,
  className,
  id,
  ...inputProps
}: TextFieldProps) {
  const invalid = Boolean(error);
  const fldClasses = ["fld", compact ? "c" : "", invalid ? "bad" : "", readOnly ? "ro" : ""]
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
      <div className={fldClasses}>
        <BaseInput id={id} readOnly={readOnly} {...inputProps} />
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

export interface DateFieldProps
  extends Omit<ComponentPropsWithoutRef<"input">, "type" | "size" | "className"> {
  label: string;
  hint?: string;
  error?: string;
  compact?: boolean;
  className?: string;
}

export function DateField({
  label,
  hint,
  error,
  compact = false,
  readOnly = false,
  className,
  id,
  ...inputProps
}: DateFieldProps) {
  return (
    <TextField
      type="date"
      label={label}
      hint={hint}
      error={error}
      compact={compact}
      readOnly={readOnly}
      className={className}
      id={id}
      {...inputProps}
    />
  );
}
