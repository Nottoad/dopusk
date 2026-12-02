import { Button as BaseButton } from "@base-ui/react/button";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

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
    inline ? "inline" : "",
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
      title={typeof children === "string" ? children : undefined}
      {...rest}
    >
      {busy && busyLabel ? busyLabel : children}
    </BaseButton>
  );
}
