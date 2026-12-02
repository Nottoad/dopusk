import { Select as BaseSelect } from "@base-ui/react/select";
import type { ReactNode } from "react";
import { CheckIcon, ChevronDownIcon, XIcon } from "./Icons";
import type { SelectOption } from "./Select";

export interface SettingRowProps {
  label: string;
  htmlFor?: string;
  description?: string;
  meta?: ReactNode;
  error?: string;
  modified?: boolean;
  controlClassName?: string;
  children: ReactNode;
}

export function SettingRow({
  label,
  htmlFor,
  description,
  meta,
  error,
  modified = false,
  controlClassName,
  children,
}: SettingRowProps) {
  return (
    <div
      className="li"
      style={{
        flexWrap: "wrap",
        justifyContent: "space-between",
        alignItems: "center",
      }}
    >
      <div
        className="col"
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: "60%",
          minWidth: "60%",
          gap: 4,
        }}
      >
        <div className="row" style={{ gap: 8 }}>
          {modified ? <span className="sdot now" aria-hidden="true" /> : null}
          {htmlFor ? (
            <label htmlFor={htmlFor} className="b">
              {label}
            </label>
          ) : (
            <span className="b">{label}</span>
          )}
        </div>
        {description ? <span className="sm mu">{description}</span> : null}
        {meta ? <span className="sm mu">{meta}</span> : null}
        {error ? <span className="hint err-tx">{error}</span> : null}
      </div>
      <div
        className={controlClassName}
        style={controlClassName ? undefined : { flex: "0 1 auto", maxWidth: "100%" }}
      >
        {children}
      </div>
    </div>
  );
}

export interface InlineSelectProps<T extends string = string> {
  id?: string;
  ariaLabel: string;
  options: readonly SelectOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  invalid?: boolean;
  className?: string;
}

export function InlineSelect<T extends string = string>({
  id,
  ariaLabel,
  options,
  value,
  onValueChange,
  invalid = false,
  className,
}: InlineSelectProps<T>) {
  const selectedOption = options.find((opt) => opt.value === value);
  const triggerClasses = ["fld", "c", invalid ? "bad" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(next) => {
        if (next !== null) {
          onValueChange(next as T);
        }
      }}
    >
      <BaseSelect.Trigger
        id={id}
        aria-label={ariaLabel}
        title={selectedOption?.label ?? value}
        className={triggerClasses}
        style={{ justifyContent: "space-between", cursor: "pointer" }}
      >
        <BaseSelect.Value>{selectedOption?.label ?? value}</BaseSelect.Value>
        <BaseSelect.Icon>
          <ChevronDownIcon />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner
          className="select-positioner"
          sideOffset={4}
          align="start"
          alignItemWithTrigger={false}
        >
          <BaseSelect.Popup className="select-popup">
            <BaseSelect.List>
              {options.map((opt) => (
                <BaseSelect.Item key={opt.value} value={opt.value} className="select-item">
                  <BaseSelect.ItemText>{opt.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator>
                    <CheckIcon />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}

export interface OwnerChipProps {
  avatar?: ReactNode;
  label: string;
  removeLabel?: string;
  onRemove?: () => void;
  disabled?: boolean;
}

export function OwnerChip({
  avatar,
  label,
  removeLabel,
  onRemove,
  disabled = false,
}: OwnerChipProps) {
  return (
    <span
      className="sunk"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        paddingBlock: 4,
        paddingInline: 8,
        maxWidth: "100%",
      }}
    >
      {avatar ?? null}
      <span className="b cut" title={label}>
        {label}
      </span>
      {onRemove ? (
        <button
          type="button"
          className="btn t i"
          aria-label={removeLabel ?? label}
          disabled={disabled}
          onClick={onRemove}
        >
          <XIcon size={12} />
        </button>
      ) : null}
    </span>
  );
}
