import { Select as BaseSelect } from "@base-ui/react/select";
import { CheckIcon, ChevronDownIcon } from "./Icons";
import type { SelectOption } from "./Select";

export interface FilterSelectProps<T extends string = string> {
  ariaLabel: string;
  options: readonly SelectOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  id?: string;
}

export function FilterSelect<T extends string = string>({
  ariaLabel,
  options,
  value,
  onValueChange,
  id,
}: FilterSelectProps<T>) {
  const selectedOption = options.find((opt) => opt.value === value);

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
        title={selectedOption?.label ?? value}
        id={id}
        aria-label={ariaLabel}
        className="fld c"
        style={{ width: "auto", cursor: "pointer" }}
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
