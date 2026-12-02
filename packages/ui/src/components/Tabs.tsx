import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import type { ReactNode } from "react";

export interface TabItem<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  content?: ReactNode;
}

export interface TabsProps<T extends string = string> {
  items: readonly TabItem<T>[];
  value: T;
  onValueChange: (value: T) => void;
  ariaLabel?: string;
  renderPanels?: boolean;
}

export function Tabs<T extends string = string>({
  items,
  value,
  onValueChange,
  ariaLabel,
  renderPanels = false,
}: TabsProps<T>) {
  return (
    <BaseTabs.Root
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") {
          onValueChange(next as T);
        }
      }}
    >
      <BaseTabs.List className="tabs" aria-label={ariaLabel}>
        {items.map((item) => (
          <BaseTabs.Tab
            key={item.value}
            value={item.value}
            className={item.value === value ? "tab on" : "tab"}
          >
            <span>{item.label}</span>
            {item.count !== undefined ? <span className="mono">{item.count}</span> : null}
          </BaseTabs.Tab>
        ))}
      </BaseTabs.List>
      {renderPanels
        ? items.map((item) => (
            <BaseTabs.Panel key={item.value} value={item.value}>
              {item.content}
            </BaseTabs.Panel>
          ))
        : null}
    </BaseTabs.Root>
  );
}
