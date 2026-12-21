import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Button as UiButton } from "@/components/ui/button";
import { Icon } from "./Icon";

const variantMap = {
  primary: "default",
  secondary: "secondary",
  outline: "outline",
  /** Outline with destructive text: a quiet entry to a destructive step. */
  "outline-destructive": "outline",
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
  "bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:ring-destructive/40 dark:bg-destructive dark:hover:bg-destructive/90";
const variantClass: Partial<Record<keyof typeof variantMap, string>> = {
  primary: "hover:bg-primary-hover",
  inverse: "bg-inverse text-inverse-foreground hover:bg-inverse/85",
  // Quiet action on a page (Load more, "Show all except Closed").
  outline:
    "border-border bg-card text-foreground hover:bg-subtle dark:border-border dark:bg-card dark:hover:bg-subtle",
  // Post page "Delete" (post-author.png); the confirm step is `destructive`.
  "outline-destructive":
    "border-border bg-card text-destructive hover:bg-subtle hover:text-destructive focus-visible:ring-destructive/40 dark:border-border dark:bg-card dark:hover:bg-subtle",
  destructive: destructiveClass,
  danger: destructiveClass,
};

const face =
  "col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5";

export type ButtonProps = {
  variant?: keyof typeof variantMap;
  size?: keyof typeof sizeMap;
  loading?: boolean;
  /**
   * DESIGN.md §7 loading state: disabled + aria-busy + spinner + this "…ing"
   * label (e.g. "Posting…") in place of the children; the width stays stable.
   */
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
      {/* The faces share one grid cell, so the width never jumps; a hidden
          face is visibility:hidden (out of the accessible name). Without a
          loadingLabel the spinner sits over the children, which keep the
          name (opacity 0, still in the accessibility tree). */}
      <span className="relative grid">
        <span
          className={`${face} ${!loading ? "" : loadingLabel ? "invisible" : "opacity-0"}`}
        >
          {children}
        </span>
        {loadingLabel ? (
          <span
            aria-hidden={!loading || undefined}
            className={`${face} ${loading ? "" : "invisible"}`}
          >
            <Icon name="spinner" />
            {loadingLabel}
          </span>
        ) : loading ? (
          <span aria-hidden="true" className={`${face} absolute inset-0`}>
            <Icon name="spinner" />
          </span>
        ) : null}
      </span>
    </UiButton>
  );
}

/** A navigation link that looks like a Button (same variants and sizes). */
export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  scroll,
  children,
}: {
  href: string;
  variant?: keyof typeof variantMap;
  size?: keyof typeof sizeMap;
  /** next/link `scroll` (false keeps the position on a filter change). */
  scroll?: boolean;
  children: ReactNode;
}) {
  return (
    <UiButton
      asChild
      variant={variantMap[variant]}
      size={sizeMap[size]}
      className={`${sizeClass[size]} ${variantClass[variant] ?? ""}`}
    >
      <Link href={href} scroll={scroll}>
        {children}
      </Link>
    </UiButton>
  );
}
