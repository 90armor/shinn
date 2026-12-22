import type { Member } from "@/features/member/service";
import type { CurrencyCode } from "@/lib/currency";
import { groupRuns } from "@/lib/runs";
import { DateHeading } from "./DateHeading";
import { DeletedExpenses } from "./DeletedExpenses";
import { ExpenseItem } from "./ExpenseItem";
import type { DeletedExpense, Expense } from "./service";

// Names the group page's Members tab; change it together with that tab.
export const ADD_MEMBER_FIRST_TEXT =
  "Add a member in Members before adding an expense.";

export type ExpensesSectionProps = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly Member[];
  expenses: readonly Expense[];
  /**
   * Deleted in the last 7 days, last deleted first, listed at the end with
   * Restore; `now` is the page's clock, for "Deleted 2 hours ago".
   */
  deleted?: Readonly<{ expenses: readonly DeletedExpense[]; now: Date }>;
};

/**
 * Expenses (newest first), the group page's Expenses tab: no heading (the tab
 * names it) and no "Add expense" (the page's one is above the tabs, in the
 * who-pays-whom or Get started card). Grouped under date headings ("Today ·
 * Thu 17 Dec"), so no row repeats its date. Each row (ExpenseItem) is one
 * button that opens the expense's detail, with Edit and Delete. One list for
 * every width, not a table (docs/decisions.md › Phone layout for expenses).
 * Keyed by expense id, so each row's Modal state stays with its expense.
 */
export function ExpensesSection({
  groupId,
  currency,
  members,
  expenses,
  deleted,
}: ExpensesSectionProps) {
  return (
    <div className="flex flex-col gap-4">
      {members.length === 0 ? (
        <p className="text-muted">{ADD_MEMBER_FIRST_TEXT}</p>
      ) : expenses.length === 0 ? (
        <p className="text-muted">No expenses yet.</p>
      ) : (
        groupRuns(expenses, (expense) => expense.date).map(
          ([date, dayExpenses]) => (
            <section key={date} className="flex flex-col gap-1">
              <DateHeading date={date} />
              <ul className="flex flex-col divide-y divide-border">
                {dayExpenses.map((expense) => (
                  <li key={expense.id}>
                    <ExpenseItem
                      groupId={groupId}
                      currency={currency}
                      members={members}
                      expense={expense}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ),
        )
      )}
      {deleted && (
        <DeletedExpenses
          groupId={groupId}
          deleted={deleted.expenses}
          now={deleted.now}
        />
      )}
    </div>
  );
}
