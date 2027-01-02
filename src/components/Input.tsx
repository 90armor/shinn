import { useId, type InputHTMLAttributes, type Ref } from "react";
import { cx } from "@/lib/cx";
import { FieldRow, fieldRowLabelClassName } from "./FieldRow";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  ref?: Ref<HTMLInputElement>;
  hint?: string;
  error?: string;
  /** "row": settings-style FieldRow (label + hint left, field right). */
  layout?: "stacked" | "row";
  /** Big, semibold text: the one number a form is about (Add expense's Amount). */
  large?: boolean;
};

/**
 * The borderless field look of Input's <input>, for a custom row that needs
 * two inputs side by side (an exact split row: note and amount).
 */
export function fieldInputClassName(error?: boolean, large?: boolean): string {
  return cx(
    // Borderless: a soft fill at rest, surface while focused; an error
    // is a ring inside the field, so nothing moves.
    // leading-9: an <input> clips its text at the line's height, and a
    // 24px line cut the tails of Burmese letters. It fits in the 44px.
    "min-h-11 rounded-md bg-field px-3 leading-9 text-ink placeholder:text-muted",
    // A large field's placeholder stays normal weight, so empty never
    // looks filled.
    large
      ? "text-xl font-semibold tabular-nums placeholder:font-normal"
      : "text-base",
    "focus-visible:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
    // forced-colors: the fill is dropped there, so draw an edge.
    "disabled:cursor-not-allowed disabled:text-muted disabled:opacity-60 forced-colors:border",
    error && "inset-ring-2 inset-ring-danger",
  );
}

export function Input({
  label,
  hint,
  error,
  layout = "stacked",
  large = false,
  id,
  className,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  const row = layout === "row";

  const labelElement = (
    <label
      htmlFor={inputId}
      className={row ? fieldRowLabelClassName : "text-sm font-medium text-ink"}
    >
      {label}
    </label>
  );
  const inputElement = (
    <input
      id={inputId}
      aria-describedby={describedBy}
      aria-invalid={error ? true : undefined}
      className={cx(fieldInputClassName(Boolean(error), large), className)}
      {...props}
    />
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

  if (row) {
    return (
      <FieldRow label={labelElement} hint={hintElement}>
        {inputElement}
        {errorElement}
      </FieldRow>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {labelElement}
      {inputElement}
      {hintElement}
      {errorElement}
    </div>
  );
}
