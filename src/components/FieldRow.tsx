import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export type FieldRowProps = {
  /** The field's name element: a `<label htmlFor>` or a `<span id>` for aria-labelledby. */
  label: ReactNode;
  /** Shown under the label, on the left. The caller gives it the id it wires. */
  hint?: ReactNode;
  /** The control, and its error line under it, on the right. */
  children: ReactNode;
  className?: string;
};

/**
 * Settings-style row: label + hint on the left, the control on the right, a
 * thin line under it. Both sides have a basis, so on a narrow screen the row
 * wraps: label on top, control below. Layout only: the component that renders
 * it keeps the ids and aria wiring (Input, SegmentedControl with layout="row").
 */
export function FieldRow({ label, hint, children, className }: FieldRowProps) {
  return (
    <div
      className={cx(
        "flex flex-wrap items-start gap-x-8 gap-y-3 border-b border-border py-5",
        className,
      )}
    >
      <div className="flex min-w-0 flex-[1_1_12rem] flex-col gap-1">
        {label}
        {hint}
      </div>
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1.5">
        {children}
      </div>
    </div>
  );
}

/** Label text style in a row: a little larger than the stacked label. */
export const fieldRowLabelClassName = "text-base font-medium text-ink";
