import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { Radio as BaseRadio } from "@base-ui/react/radio";
import { RadioGroup as BaseRadioGroup } from "@base-ui/react/radio-group";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { useId } from "react";
import { CheckIcon } from "./Icons";

export interface CheckboxProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
}

export function Checkbox({ label, checked, onCheckedChange, disabled = false, id }: CheckboxProps) {
  return (
    <label className="opt" htmlFor={id}>
      <BaseCheckbox.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className={checked ? "cb on" : "cb"}
      >
        <BaseCheckbox.Indicator>
          <CheckIcon size={12} />
        </BaseCheckbox.Indicator>
      </BaseCheckbox.Root>
      <span>{label}</span>
    </label>
  );
}

export interface SwitchProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
}

export function Switch({ label, checked, onCheckedChange, disabled = false, id }: SwitchProps) {
  return (
    <label className="opt" htmlFor={id}>
      <BaseSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className={checked ? "sw on" : "sw"}
      >
        <BaseSwitch.Thumb className="sw-thumb" />
      </BaseSwitch.Root>
      <span>{label}</span>
    </label>
  );
}

export interface RadioOption<T extends string = string> {
  value: T;
  label: string;
}

export interface RadioGroupProps<T extends string = string> {
  label?: string;
  options: readonly RadioOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
}

export function RadioGroup<T extends string = string>({
  label,
  options,
  value,
  onValueChange,
}: RadioGroupProps<T>) {
  const baseId = useId();
  return (
    <BaseRadioGroup
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") {
          onValueChange(next as T);
        }
      }}
      className="col"
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        const itemId = `${baseId}-${opt.value}`;
        return (
          <label key={opt.value} className="opt" htmlFor={itemId}>
            <BaseRadio.Root id={itemId} value={opt.value} className={selected ? "rd on" : "rd"} />
            <span>{opt.label}</span>
          </label>
        );
      })}
    </BaseRadioGroup>
  );
}
