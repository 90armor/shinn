import { useId } from "react";
import { cx } from "@/lib/cx";
import { CheckIcon } from "./Icons";

export type RadioOption = { value: string; label: string };

/**
 * "pills": each option a rounded pill, outlined, filled grey (chosen) when chosen, with the
 * native input stretched over it with no appearance, so clicks, arrow keys,
 * form posts and reset stay the browser's (mockup C-Expense: Paid by,
 * Shared by), and a ✓ on the chosen ones. Shared with CheckboxGroup.
 */
export type ChoiceAppearance = "chips" | "pills";

/**
 * The pill's <label>: `group/pill`, so a child can show only while checked.
 * An error never rings the pills (too heavy, one per option): the group's
 * legend turns red (legendClassName) over one error message.
 */
export function pillLabelClassName(): string {
  return cx(
    "group/pill relative flex min-h-9 max-w-full min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-sm text-ink inset-ring inset-ring-chosen",
    // The thin edge goes when the fill comes: outline or fill, never both.
    "not-has-checked:not-has-disabled:hover:bg-field has-checked:inset-ring-0",
    // 36px tall, hit area stretched to 44px; rows sit 8px apart (gap-2), so
    // the hit areas of two rows meet and never overlap.
    "before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']",
    "has-checked:bg-chosen has-checked:font-semibold",
    "has-disabled:cursor-not-allowed has-disabled:opacity-60",
    // Forced colors drop fills: an edge always, an outline when chosen.
    "forced-colors:border forced-colors:has-checked:outline-2",
  );
}

/** The legend of a group of pills: red with an error, as its message is. */
export function legendClassName(
  appearance: ChoiceAppearance,
  error?: boolean,
): string {
  return cx(
    "text-sm font-medium",
    appearance === "pills" && error ? "text-danger" : "text-ink",
  );
}

/**
 * The chosen pill's ✓, hidden on the others, so the choice is never the
 * fill colour alone (DESIGN_SYSTEM: never colour as the only signal).
 */
export function PillCheck() {
  return (
    <span className="hidden group-has-checked/pill:contents">
      <CheckIcon />
    </span>
  );
}

/** The pill's native input: no look of its own, covering the whole pill. */
export const pillInputClassName =
  "absolute inset-0 cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed";

export type RadioGroupProps = {
  /** Shown as the fieldset legend. */
  label: string;
  name: string;
  options: readonly RadioOption[];
  /** Uncontrolled: the option checked on render (and after a form reset). */
  defaultValue?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  /** "chips" (default): a native radio in a soft chip; "pills": see above. */
  appearance?: ChoiceAppearance;
};

export function RadioGroup({
  label,
  name,
  options,
  defaultValue,
  hint,
  error,
  disabled,
  appearance = "chips",
}: RadioGroupProps) {
  const id = useId();
  const legendId = `${id}-legend`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <fieldset
      role="radiogroup"
      aria-labelledby={legendId}
      aria-describedby={describedBy}
      aria-invalid={error ? true : undefined}
      disabled={disabled}
      // min-w-0: a fieldset defaults to min-inline-size: min-content, so a
      // long unbreakable label would make it wider than its container.
      className="flex min-w-0 flex-col gap-1.5"
    >
      <legend
        id={legendId}
        className={cx("mb-1.5", legendClassName(appearance, Boolean(error)))}
      >
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) =>
          appearance === "pills" ? (
            <label key={option.value} className={pillLabelClassName()}>
              <input
                type="radio"
                name={name}
                value={option.value}
                defaultChecked={option.value === defaultValue}
                className={pillInputClassName}
              />
              <PillCheck />
              <span className="min-w-0 break-words">{option.label}</span>
            </label>
          ) : (
            <label
              key={option.value}
              className={cx(
                "flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded-md bg-field px-3 text-base text-ink",
                "has-checked:font-medium has-focus-visible:bg-surface has-disabled:cursor-not-allowed has-disabled:text-muted has-disabled:opacity-60 forced-colors:border",
                error && "inset-ring-2 inset-ring-danger",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                defaultChecked={option.value === defaultValue}
                className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              />
              <span className="min-w-0 break-words">{option.label}</span>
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
