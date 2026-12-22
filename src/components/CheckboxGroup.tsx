import { useId, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import {
  PillCheck,
  legendClassName,
  pillInputClassName,
  pillLabelClassName,
  type ChoiceAppearance,
} from "./RadioGroup";

export type CheckboxOption = { value: string; label: string };

export type CheckboxGroupProps = {
  /** Shown as the fieldset legend. */
  label: string;
  /** Shared by every checkbox, so the form sends one entry per checked box. */
  name: string;
  options: readonly CheckboxOption[];
  /** Uncontrolled: the options checked on render (and after a form reset). */
  defaultValues?: readonly string[];
  hint?: string;
  error?: string;
  disabled?: boolean;
  /** At the right end of the label's line, e.g. each person's amount. */
  aside?: ReactNode;
  /** "chips" (default): a native checkbox in a soft chip; "pills": a stronger grey when checked, with a ✓ (RadioGroup's ChoiceAppearance). */
  appearance?: ChoiceAppearance;
};

export function CheckboxGroup({
  label,
  name,
  options,
  defaultValues = [],
  hint,
  error,
  disabled,
  appearance = "chips",
  aside,
}: CheckboxGroupProps) {
  const id = useId();
  const legendId = `${id}-legend`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  // A <fieldset> is a group named by its legend. aria-invalid goes on each
  // checkbox: the checkbox role supports it, the group role does not.
  return (
    <fieldset
      aria-labelledby={legendId}
      aria-describedby={describedBy}
      disabled={disabled}
      // min-w-0: a fieldset defaults to min-inline-size: min-content, so a
      // long unbreakable label would make it wider than its container.
      className="flex min-w-0 flex-col gap-1.5"
    >
      {aside === undefined ? (
        <legend
          id={legendId}
          className={cx("mb-1.5", legendClassName(appearance, Boolean(error)))}
        >
          {label}
        </legend>
      ) : (
        // Not a <legend>: nothing can sit beside one. aria-labelledby names
        // the group either way.
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
          <span
            id={legendId}
            className={legendClassName(appearance, Boolean(error))}
          >
            {label}
          </span>
          {aside}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {options.map((option) =>
          appearance === "pills" ? (
            <label key={option.value} className={pillLabelClassName()}>
              <input
                type="checkbox"
                name={name}
                value={option.value}
                defaultChecked={defaultValues.includes(option.value)}
                aria-invalid={error ? true : undefined}
                className={pillInputClassName}
              />
              <PillCheck />
              <span className="min-w-0 break-words">{option.label}</span>
            </label>
          ) : (
            <label
              key={option.value}
              className={cx(
                "flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded-md bg-field px-3 text-base break-words text-ink",
                "has-checked:font-medium has-focus-visible:bg-surface has-disabled:cursor-not-allowed has-disabled:text-muted has-disabled:opacity-60 forced-colors:border",
                error && "inset-ring-2 inset-ring-danger",
              )}
            >
              <input
                type="checkbox"
                name={name}
                value={option.value}
                defaultChecked={defaultValues.includes(option.value)}
                aria-invalid={error ? true : undefined}
                className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              />
              <span className="min-w-0">{option.label}</span>
            </label>
          ),
        )}
      </div>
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
    </fieldset>
  );
}
