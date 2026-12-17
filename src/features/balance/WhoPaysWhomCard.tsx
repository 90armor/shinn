import { ArrowRightIcon } from "@/components/Icons";
import { AddExpenseForm } from "@/features/expense/AddExpenseForm";
import type { Expense } from "@/features/expense/service";
import type { Member } from "@/features/member/service";
import { SettleForm } from "@/features/settlement/SettleForm";
import type { CurrencyCode } from "@/lib/currency";
import { initials } from "@/lib/initials";
import { cx } from "@/lib/cx";
import { formatAmount } from "@/lib/money";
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
 * as one row (initials "A → B", names, the amount as a right-aligned
 * column, "65,000 MMK" with the currency small and muted; on phones the
 * names sit over the amount) with its own "Mark as paid" button ("Paid" on
 * phones) + confirm Modal (SettleForm). Each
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
              className="flex min-h-14 items-center gap-2 border-b border-border py-2 sm:gap-3"
            >
              {/* Decoration: the names say the same. */}
              <span aria-hidden="true" className="flex shrink-0 items-center">
                <Initials name={transfer.from.name} tone="owe" />
                <span className="text-muted">
                  <ArrowRightIcon />
                </span>
                <Initials name={transfer.to.name} tone="owed" />
              </span>
              {/* Names never wrap: long ones end in "…" (the full line is
                  the title, and the button's label). From sm up the amount is
                  its own right-aligned column (`contents`: one element still
                  holds the text "A pays B amount"); on phones the names sit
                  over the amount, so neither squeezes the other out; only a
                  huge amount on a narrow phone breaks onto a second line. */}
              <span className="flex min-w-0 flex-1 flex-col sm:contents">
                <span
                  className="truncate text-sm text-ink sm:min-w-0 sm:flex-1 sm:text-base"
                  title={`${transfer.from.name} pays ${transfer.to.name}`}
                >
                  {`${transfer.from.name} pays ${transfer.to.name}`}
                </span>{" "}
                <span className="font-semibold tabular-nums max-sm:self-start max-sm:[overflow-wrap:anywhere] sm:shrink-0 sm:text-right sm:whitespace-nowrap">
                  {formatAmount(transfer.amount)}{" "}
                  <span className="text-xs font-medium text-muted">
                    {transfer.amount.currency}
                  </span>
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

const toneClasses = {
  owe: "bg-owe-subtle text-owe",
  owed: "bg-owed-subtle text-owed",
} as const;

/** A member's initials in a small circle: who pays (owe) or who is paid (owed). */
function Initials({
  name,
  tone,
}: {
  name: string;
  tone: keyof typeof toneClasses;
}) {
  return (
    <span
      className={cx(
        "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        toneClasses[tone],
      )}
    >
      {initials(name)}
    </span>
  );
}
