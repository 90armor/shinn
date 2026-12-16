import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

export type ChipButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Dashed outline and primary text, for an "add" chip at the end of a row. */
  dashed?: boolean;
};

/**
 * A pill-shaped button for a row of chips (Get started's member names).
 * It looks 32px tall, but a `before:` layer stretches its hit area to 44px
 * (6px above and below) and it is at least 44px wide, so wrap chips in a container with at least `gap-3`
 * between rows or the hit areas overlap (docs/DESIGN_SYSTEM.md › Rules, touch targets).
 * Defaults to `type="button"`.
 */
export function ChipButton({
  dashed = false,
  type = "button",
  className,
  children,
  ...props
}: ChipButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        "relative inline-flex min-h-8 min-w-11 max-w-full items-center justify-center rounded-full px-3 text-sm break-words transition-colors",
        "before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        "disabled:cursor-not-allowed disabled:opacity-50",
        dashed
          ? "border border-dashed border-border-strong font-medium text-primary not-disabled:hover:bg-field"
          : "bg-field text-ink not-disabled:hover:bg-border forced-colors:border",
        className,
      )}
      {...props}
    >
      {/* A span, not bare text: an anonymous flex item can't shrink below
          its longest word, so a long name would overflow (ui.md › Option
          groups overflow). */}
      <span className="min-w-0 break-words">{children}</span>
    </button>
  );
}
