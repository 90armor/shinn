import { useId, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { FieldRow, fieldRowLabelClassName } from "./FieldRow";
import type { RadioOption } from "./RadioGroup";

/**
 * With an `icon`, the segment shows only the icon; the label stays the radio's
 * accessible name (visually hidden) and its hover tooltip.
 */
export type SegmentOption = RadioOption & { icon?: ReactNode };

type SegmentedControlBaseProps = {
  /** Shown as the fieldset legend. */
  label: string;
  name: string;
  /** 2–4 short, exclusive options (e.g. currency codes), in equal columns (sized to their words when `compact` or `size="small"`). */
  options: readonly SegmentOption[];
  hint?: string;
  error?: string;
  disabled?: boolean;
  /**
   * "row": settings-style FieldRow (label + hint left, bar right). The group
   * is then a `<div role="radiogroup">` named by a `<span>`: a fieldset's
   * legend can't be laid out beside its content.
   * "inline": the label and the bar on one line, the bar at the right end
   * (the sidebar's Theme); also a `<div role="radiogroup">`.
   */
  layout?: "stacked" | "row" | "inline";
  /**
   * Longer words in a narrow space (Add expense's Split, "Exact amounts"):
   * labels never wrap, columns are sized to their words (then the spare
   * room is shared out) instead of equal, each keeps room for its bold
   * text, and below sm the text and padding are smaller.
   */
  compact?: boolean;
  /**
   * "small": the bar is only as wide as its segments (36px tall in a 44px
   * bar; an icon segment 44px wide), and in a row it sits at the right end.
   * Each segment's hit area is stretched to the bar's full 44px height.
   */
  size?: "default" | "small";
};

/** Uncontrolled (a form field) or controlled; the types never allow a value with no handler. */
export type SegmentedControlProps = SegmentedControlBaseProps &
  (
    | {
        /** Uncontrolled: the option checked on render (and after a form reset). */
        defaultValue?: string;
        value?: undefined;
        onValueChange?: undefined;
      }
    | {
        defaultValue?: undefined;
        /** Controlled: the checked option (null: none, e.g. before hydration). */
        value: string | null;
        onValueChange: (value: string) => void;
      }
  );

/**
 * Radio buttons drawn as one segmented bar. Each segment is a native radio
 * stretched over its label with no appearance, so clicks, arrow keys, form
 * posts and reset all stay the browser's.
 */
export function SegmentedControl({
  label,
  name,
  options,
  defaultValue,
  value,
  onValueChange,
  hint,
  error,
  disabled,
  layout = "stacked",
  compact = false,
  size = "default",
}: SegmentedControlProps) {
  const small = size === "small";
  const id = useId();
  const legendId = `${id}-legend`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const bar = (
    <div
      className={cx(
        "grid grid-flow-col gap-1 rounded-lg bg-field p-1 forced-colors:border",
        // Compact: columns sized to their words, then the spare room shared
        // out, so bold "Exact amounts" never spills out of an equal column
        // (and fits on one line at 320px).
        compact || small ? "auto-cols-auto" : "auto-cols-fr",
        small && "w-fit shrink-0",
        small && layout === "row" && "self-end",
        error && "inset-ring-2 inset-ring-danger",
      )}
    >
      {options.map((option) => (
        <label
          key={option.value}
          title={option.icon === undefined ? undefined : option.label}
          className={cx(
            "relative flex min-w-0 cursor-pointer items-center justify-center rounded-md text-base text-muted",
            small
              ? // 36px tall, hit area stretched over the bar's padding to 44px.
                cx(
                  "min-h-9 before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']",
                  option.icon === undefined ? "px-3.5" : "w-11",
                )
              : "min-h-11 px-3",
            // Selected: fill, shadow and bold, no outline, so it never relies
            // on the fill alone (white on the light field is only 1.17:1).
            "has-checked:bg-segment has-checked:font-semibold has-checked:text-ink has-checked:shadow-segment",
            // Forced colors drop fills and shadows; an outline stays.
            "forced-colors:has-checked:outline-2",
            "has-disabled:cursor-not-allowed has-disabled:opacity-60",
            compact && "whitespace-nowrap max-sm:px-1 max-sm:text-sm",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            {...(value === undefined
              ? { defaultChecked: option.value === defaultValue }
              : {
                  checked: option.value === value,
                  onChange: () => onValueChange(option.value),
                })}
            // The row and inline layouts have no fieldset to disable its radios.
            disabled={disabled}
            className="absolute inset-0 cursor-pointer appearance-none rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed"
          />
          {option.icon}
          <span
            // Compact: an invisible bold copy holds the bold width, so the
            // words don't shift when the selection moves.
            data-label={compact ? option.label : undefined}
            className={cx(
              "min-w-0 break-words",
              option.icon !== undefined && "sr-only",
              compact &&
                "inline-flex flex-col items-center after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)]",
            )}
          >
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
  const hintElement = hint && (
    <p id={hintId} className="text-sm text-muted">
      {hint}
    </p>
  );
  const errorElement = error && (
    <p id={errorId} className="text-sm font-medium text-danger">
      Error: {error}
    </p>
  );

  if (layout === "inline") {
    return (
      <div
        role="radiogroup"
        aria-labelledby={legendId}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className="flex min-w-0 flex-col gap-1.5"
      >
        {/* Never wraps: in the sidebar (240px then) a wider font (Linux CI) pushed
            the bar under the word. The word gives way, never the bar. */}
        <div className="flex items-center justify-between gap-2">
          <span
            id={legendId}
            className="min-w-0 break-words text-sm font-medium text-ink"
          >
            {label}
          </span>
          {bar}
        </div>
        {hintElement}
        {errorElement}
      </div>
    );
  }
  if (layout === "row") {
    return (
      <div
        role="radiogroup"
        aria-labelledby={legendId}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
      >
        <FieldRow
          label={
            <span id={legendId} className={fieldRowLabelClassName}>
              {label}
            </span>
          }
          hint={hintElement}
        >
          {bar}
          {errorElement}
        </FieldRow>
      </div>
    );
  }
  return (
    <fieldset
      role="radiogroup"
      aria-labelledby={legendId}
      aria-describedby={describedBy}
      aria-invalid={error ? true : undefined}
      disabled={disabled}
      // min-w-0: a fieldset defaults to min-inline-size: min-content.
      className="flex min-w-0 flex-col gap-1.5"
    >
      <legend id={legendId} className="mb-1.5 text-sm font-medium text-ink">
        {label}
      </legend>
      {bar}
      {hintElement}
      {errorElement}
    </fieldset>
  );
}
