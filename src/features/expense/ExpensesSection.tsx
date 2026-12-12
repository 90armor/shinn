import type { Member } from "@/features/member/service";
import type { CurrencyCode } from "@/lib/currency";
import { formatMoney } from "@/lib/money";
import { formatCalendarDate } from "@/lib/time";
import { AddExpenseForm } from "./AddExpenseForm";
import { EditExpenseForm } from "./EditExpenseForm";
import type { Expense } from "./service";

// Says "below": it depends on Members being rendered below Expenses on the
// group page. Change it together with the page order.
export const ADD_MEMBER_FIRST_TEXT =
  "Add a member below before adding an expense.";

/**
 * Who shares an expense, in member order: names only for an equal split,
 * each person's amount for exact ("Aung MMK 600"), each person's share count
 * for shares ("Aung (2 shares)").
 */
function sharedBy({ participants, split, amount }: Expense): string {
  if (split.mode === "equal") {
    return participants.map((member) => member.name).join(", ");
  }
  const valueOf = new Map(
    split.parts.map((part) => [part.participantId, part.value]),
  );
  return participants
    .map((member) => {
      const value = valueOf.get(member.id) ?? 0n;
      return split.mode === "exact"
        ? `${member.name} ${formatMoney({ amount: value, currency: amount.currency })}`
        : `${member.name} (${value} ${value === 1n ? "share" : "shares"})`;
    })
    .join(", ");
}

export type ExpensesSectionProps = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly Member[];
  expenses: readonly Expense[];
};

/**
 * Expenses (by date, newest first) with the "Add expense" button + Modal in the heading
 * row. One list for every width, not a table: four columns scrolled sideways on
 * a phone (docs/decisions.md › Phone layout for expenses). Each item: the
 * description (opens its Edit Modal) and the amount, then its date and who
 * paid and shared it. Keyed by expense id, so each Edit form's state stays with its expense.
 */
export function ExpensesSection({
  groupId,
  currency,
  members,
  expenses,
}: ExpensesSectionProps) {
  return (
    <section aria-labelledby="expenses-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="expenses-heading" className="text-lg font-semibold">
          Expenses
        </h2>
        {/* No members: the service would reject any expense (the payer must be a member). */}
        {members.length > 0 && (
          <AddExpenseForm
            groupId={groupId}
            currency={currency}
            members={members}
          />
        )}
      </div>
      {members.length === 0 ? (
        <p className="text-muted">{ADD_MEMBER_FIRST_TEXT}</p>
      ) : expenses.length === 0 ? (
        <p className="text-muted">No expenses yet.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">Newest first</p>
          <ul className="flex flex-col divide-y divide-border">
            {expenses.map((expense) => (
              <li key={expense.id} className="flex flex-col gap-1 py-2">
                {/* items-baseline: the amount follows the description's first
                    line, also when the description wraps (centring it in a
                    44px box put it 11px lower then; measured). */}
                <div className="flex items-baseline justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <EditExpenseForm
                      groupId={groupId}
                      currency={currency}
                      members={members}
                      expense={expense}
                    />
                  </div>
                  <span className="font-medium whitespace-nowrap">
                    {formatMoney(expense.amount)}
                  </span>
                </div>
                <p className="min-w-0 text-sm break-words text-muted">
                  <time dateTime={expense.date}>
                    {formatCalendarDate(expense.date)}
                  </time>
                  {` · Paid by ${expense.payer.name} · Shared by ${sharedBy(expense)}`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
