import { AmountText } from "@/components/AmountText";
import { ChevronRightIcon } from "@/components/Icons";
import { formatCalendarDate } from "@/lib/time";
import type { Expense } from "./service";

/** An expense with no description, in the Expenses list and Repeat… list. */
export const NO_DESCRIPTION_TEXT = "No description";

type Props = {
  /** From repeatChoices: one per description, newest first. */
  choices: readonly Expense[];
  onPick: (expense: Expense) => void;
};

/**
 * Repeat…'s list: one button per past expense (description, who paid, its
 * date, the amount, a chevron as in the Expenses list). Picking one opens Add
 * expense filled in from it.
 */
export function RepeatList({ choices, onPick }: Props) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {choices.map((expense) => (
        <li key={expense.id}>
          <button
            type="button"
            onClick={() => onPick(expense)}
            className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-left not-disabled:hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className={
                  expense.description
                    ? "font-medium break-words text-ink"
                    : "font-medium text-muted"
                }
              >
                {expense.description ?? NO_DESCRIPTION_TEXT}
              </span>
              <span className="text-sm break-words text-muted">
                {`${expense.payer.name} paid · ${formatCalendarDate(expense.date)}`}
              </span>
            </span>
            <AmountText
              money={expense.amount}
              className="font-semibold text-ink"
            />
            <span className="text-muted">
              <ChevronRightIcon />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
