import { Button as BaseButton } from "@base-ui/react/button";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "tertiary" | "danger" | "dangerFilled";
export type ButtonSize = "sm" | "md" | "lg";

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
  busy?: boolean;
  busyLabel?: string;
  children?: ReactNode;
}

export function Button({
  variant = "secondary",
  size = "sm",
  iconOnly = false,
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
      {...rest}
    >
      {busy && busyLabel ? busyLabel : children}
    </BaseButton>
  );
}
