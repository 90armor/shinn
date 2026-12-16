import { useId, type InputHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
};

export function Input({
  label,
  hint,
  error,
  id,
  className,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={inputId}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={cx(
          // Borderless: a soft fill at rest, surface while focused; an error
          // is a ring inside the field, so nothing moves.
          "min-h-11 rounded-md bg-field px-3 text-base text-ink placeholder:text-muted",
          "focus-visible:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
          // forced-colors: the fill is dropped there, so draw an edge.
          "disabled:cursor-not-allowed disabled:text-muted disabled:opacity-60 forced-colors:border",
          error && "inset-ring-2 inset-ring-danger",
          className,
        )}
        {...props}
      />
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          Error: {error}
        </p>
      )}
    </div>
  );
}
