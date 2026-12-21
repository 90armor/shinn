import { cx } from "@/lib/cx";

/**
 * A grey placeholder block while content loads, in the shape of what comes
 * (size it with `className`). Hidden from screen readers: the loading text
 * next to it says what is happening. Pulses only when motion is allowed.
 */
export function Skeleton({
  className,
  round = false,
}: {
  className?: string;
  /** Full-round (initials, buttons) instead of the rounded block. */
  round?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "bg-border motion-safe:animate-pulse",
        round ? "rounded-full" : "rounded-md",
        className,
      )}
    />
  );
}
