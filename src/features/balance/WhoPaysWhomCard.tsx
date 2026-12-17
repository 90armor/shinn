import { AddExpenseForm } from "@/features/expense/AddExpenseForm";
import type { Expense } from "@/features/expense/service";
import type { Member } from "@/features/member/service";
import { SettleForm } from "@/features/settlement/SettleForm";
import type { CurrencyCode } from "@/lib/currency";
import { formatMoney } from "@/lib/money";
import { settleHeading, type BalanceView } from "./balanceView";

export type WhoPaysWhomCardProps = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly Member[];
  view: BalanceView;
  /** Newest first, for Repeat… next to Add expense. */
  expenses: readonly Expense[];
};

/**
 * The group page's hero, once the group has an expense or a payment (Get
 * started stands in before that): how many payments settle everything, the
 * group's one main "Add expense", then each payment (who pays whom, in ink)
 * with its own "Mark as paid" button + confirm Modal (SettleForm). Each
 * member's net is in the Members tab (MembersSection).
 */
export function WhoPaysWhomCard({
  groupId,
  currency,
  members,
  view,
  expenses,
}: WhoPaysWhomCardProps) {
  const count = view.transfers.length;
  return (
    <section
      aria-label="Who pays whom"
      className="flex flex-col gap-4 rounded-lg bg-surface p-4 shadow-card sm:p-6 forced-colors:border"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-xl font-semibold">{settleHeading(count)}</h2>
          <p className="text-sm text-muted">
            {count > 0
              ? "Mark each one paid when the money changes hands."
              : "No payments needed."}
          </p>
        </div>
        {/* Always true here (an expense or a payment needs members); kept so
            the card never offers a form the service would reject. */}
        {members.length > 0 && (
          <AddExpenseForm
            groupId={groupId}
            currency={currency}
            members={members}
            repeatFrom={expenses}
          />
        )}
      </div>
      {count > 0 && (
        <ul
          aria-label="Who pays whom"
          className="flex flex-col border-t border-border"
        >
          {view.transfers.map((transfer) => (
            // A recomputed balance can contain a line with the same
            // from-to-amount key (settling a later greedy line need not
            // zero anyone); React then keeps its SettleForm and state,
            // so SettleForm closes its own Modal on success.
            <li
              key={`${transfer.from.id}-${transfer.to.id}-${transfer.amount.amount}`}
              className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border py-2"
            >
              <span className="min-w-0 break-words text-ink">
                {`${transfer.from.name} pays ${transfer.to.name} `}
                <span className="font-semibold whitespace-nowrap tabular-nums">
                  {formatMoney(transfer.amount)}
                </span>
              </span>
              <SettleForm
                groupId={groupId}
                from={transfer.from}
                to={transfer.to}
                amount={transfer.amount}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
