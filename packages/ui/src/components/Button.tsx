import { Button as BaseButton } from "@base-ui/react/button";
import { Children, type ComponentPropsWithoutRef, isValidElement, type ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "tertiary" | "danger" | "dangerFilled";
type ButtonSize = "sm" | "md" | "lg";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "p",
  secondary: "s",
  tertiary: "t",
  danger: "d",
  dangerFilled: "df",
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: "",
  md: "m",
  lg: "l",
};

export interface ButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "color"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  inline?: boolean;
  busy?: boolean;
  busyLabel?: string;
  children?: ReactNode;
}

function textLabel(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) => {
      if (typeof child === "string" || typeof child === "number") return String(child);
      if (isValidElement<{ children?: ReactNode }>(child)) return textLabel(child.props.children);
      return "";
    })
    .filter(Boolean)
    .join(" ");
}

export function Button({
  variant = "secondary",
  size = "sm",
  iconOnly = false,
  inline = false,
  busy = false,
  busyLabel,
  disabled = false,
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    "btn",
    VARIANT_CLASS[variant],
    SIZE_CLASS[size],
    iconOnly ? "i" : "",
    inline ? "btn-inline" : "",
    disabled && !busy ? "off" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <BaseButton
      type={type}
      disabled={disabled || busy}
      aria-busy={busy ? true : undefined}
      className={classes}
      title={busy && busyLabel ? busyLabel : rest["aria-label"] || textLabel(children)}
      {...rest}
    >
      {busy && busyLabel ? busyLabel : children}
    </BaseButton>
  );
}
