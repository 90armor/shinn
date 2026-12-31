import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

type Variant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "danger-soft"
  | "quiet"
  | "glass"
  | "in-glass";
type Size = "md" | "lg" | "icon" | "icon-lg";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

const variantClasses: Record<Variant, string> = {
  primary: "bg-primary text-on-primary not-disabled:hover:bg-primary-hover",
  secondary:
    "bg-button text-ink not-disabled:hover:bg-button-hover forced-colors:border",
  ghost: "text-primary underline-offset-4 not-disabled:hover:underline",
  danger: "bg-danger text-on-primary not-disabled:hover:bg-danger-hover",
  // Opens a confirmation (Delete…, Remove…): red words on a pale red fill, so
  // it warns without outshouting the main action. The hover is an edge, as
  // there is no stronger pale red token.
  "danger-soft":
    "bg-danger-subtle text-danger not-disabled:hover:inset-ring not-disabled:hover:inset-ring-danger forced-colors:border",
  // An icon alone with no fill (a toast's ✕, the Share link's copy icon): muted until hover.
  quiet: "text-muted not-disabled:hover:bg-field not-disabled:hover:text-ink",
  // Floats over the page (PhoneTopBar); a dialog's ✕.
  glass: "glass-float text-ink not-disabled:hover:bg-button",
  // One of several icons that share a glass pill.
  "in-glass": "text-ink not-disabled:hover:bg-button",
};

const sizeClasses: Record<Size, string> = {
  md: "min-h-11 rounded-full px-4 text-sm",
  lg: "min-h-12 rounded-full px-6 text-base",
  // An icon alone (the ✕, the calendar's month arrows): a 44px circle.
  icon: "size-11 rounded-full",
  "icon-lg": "size-12 rounded-full",
};

export type ButtonStyle = {
  variant?: Variant;
  size?: Size;
  className?: string;
};

/** Button classes, for elements that must look like a Button (e.g. a `next/link`). */
export function buttonClassName({
  variant = "primary",
  size = "md",
  className,
}: ButtonStyle = {}): string {
  return cx(
    "inline-flex min-w-11 items-center justify-center gap-2 font-medium transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
    "disabled:cursor-not-allowed disabled:opacity-50",
    variantClasses[variant],
    sizeClasses[size],
    className,
  );
}

export function Button({
  variant,
  size,
  type = "button",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName({ variant, size, className })}
      {...props}
    />
  );
}
