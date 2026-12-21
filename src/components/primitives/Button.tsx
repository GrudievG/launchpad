import type { ButtonHTMLAttributes } from "react";
import { Button as UiButton } from "@/components/ui/button";
import { Icon } from "./Icon";

const variantMap = {
  primary: "default",
  secondary: "secondary",
  inverse: "default",
  ghost: "ghost",
  destructive: "destructive",
  /** @deprecated alias of `destructive` (M1.1 name). */
  danger: "destructive",
} as const;

const sizeMap = { sm: "sm", md: "default" } as const;

// DESIGN.md §7: sizes 38 / 32, radius md; primary hovers to primary-hover.
const sizeClass = { sm: "h-8 rounded-md px-3", md: "h-9.5 rounded-md px-4" };
const destructiveClass =
  "bg-destructive-soft text-destructive hover:bg-destructive-soft/70";
const variantClass: Partial<Record<keyof typeof variantMap, string>> = {
  primary: "hover:bg-primary-hover",
  inverse: "bg-inverse text-inverse-foreground hover:bg-inverse/85",
  destructive: destructiveClass,
  danger: destructiveClass,
};

export type ButtonProps = {
  variant?: keyof typeof variantMap;
  size?: keyof typeof sizeMap;
  loading?: boolean;
  /** Shown instead of the children while loading, e.g. "Posting…". */
  loadingLabel?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className">;

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  loadingLabel,
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <UiButton
      variant={variantMap[variant]}
      size={sizeMap[size]}
      className={`${sizeClass[size]} ${variantClass[variant] ?? ""}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Icon name="spinner" /> : null}
      {loading && loadingLabel ? loadingLabel : children}
    </UiButton>
  );
}
