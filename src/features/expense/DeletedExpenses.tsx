import { AmountText } from "@/components/AmountText";
import { DELETED_KEEP_DAYS } from "@/lib/retention";
import { formatRelativeTime } from "@/lib/time";
import { RestoreExpenseButton } from "./RestoreExpenseButton";
import type { DeletedExpense } from "./service";

export const DELETED_EXPENSES_HEADING = `Deleted in the last ${DELETED_KEEP_DAYS} days`;

export type DeletedExpensesProps = {
  groupId: string;
  deleted: readonly DeletedExpense[];
  now: Date;
};

/**
 * The end of the Expenses tab: expenses deleted in the last 7 days, last
 * deleted first, each with Restore (src/lib/retention.ts). Nothing when
 * there are none. Times are relative, as in Activity, so they don't depend on
 * the server's time zone.
 */
export function DeletedExpenses({
  groupId,
  deleted,
  now,
}: DeletedExpensesProps) {
  if (deleted.length === 0) return null;
  return (
    <section aria-labelledby="deleted-expenses" className="flex flex-col gap-1">
      <h3 id="deleted-expenses" className="text-sm font-medium text-muted">
        {DELETED_EXPENSES_HEADING}
      </h3>
      <ul
        aria-labelledby="deleted-expenses"
        className="flex flex-col divide-y divide-border"
      >
        {deleted.map((expense) => {
          const name = expense.description ?? "No description";
          const instant = expense.deletedAt.toISOString();
          return (
            <li
              key={expense.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <div className="flex min-w-0 flex-col">
                <span className="break-words text-muted">{name}</span>
                <span className="text-sm text-muted">
                  <AmountText money={expense.amount} /> · Deleted{" "}
                  <time dateTime={instant} title={instant}>
                    {formatRelativeTime(expense.deletedAt, now)}
                  </time>
                </span>
              </div>
              <RestoreExpenseButton
                groupId={groupId}
                expenseId={expense.id}
                name={name}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
