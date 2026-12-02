import { Menu as BaseMenu } from "@base-ui/react/menu";
import type { ReactNode } from "react";

export interface PopoverMenuItem {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface PopoverMenuProps {
  trigger: ReactNode;
  triggerLabel?: string;
  triggerClassName?: string;
  triggerVariant?: "user" | "icon";
  header?: ReactNode;
  items: readonly PopoverMenuItem[];
  align?: "start" | "center" | "end";
}

export function PopoverMenu({
  trigger,
  triggerLabel,
  triggerClassName,
  triggerVariant = "user",
  header,
  items,
  align = "end",
}: PopoverMenuProps) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger
        aria-label={triggerLabel}
        className={triggerClassName ?? (triggerVariant === "icon" ? "btn t i" : "tb-user-btn")}
      >
        {trigger}
      </BaseMenu.Trigger>
      <BaseMenu.Portal>
        <BaseMenu.Positioner sideOffset={4} align={align}>
          <BaseMenu.Popup className="menu-popup menu-popup-bounded">
            {header ? <div className="menu-head">{header}</div> : null}
            {items.map((item) => (
              <BaseMenu.Item
                key={item.id}
                disabled={item.disabled}
                className={[
                  "menu-item",
                  item.danger ? "danger" : "",
                  item.disabled ? "off" : "",
                  item.description ? "has-desc" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={item.disabled ? undefined : item.onSelect}
              >
                {item.icon ?? null}
                {item.description ? (
                  <span className="menu-item-text">
                    <span>{item.label}</span>
                    <span className="menu-item-desc">{item.description}</span>
                  </span>
                ) : (
                  <span>{item.label}</span>
                )}
              </BaseMenu.Item>
            ))}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
