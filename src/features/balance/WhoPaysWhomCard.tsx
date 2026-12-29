import { ArrowRightIcon } from "@/components/Icons";
import { Initials } from "@/components/Initials";
import { AddExpenseForm } from "@/features/expense/AddExpenseForm";
import type { Expense } from "@/features/expense/service";
import type { Member } from "@/features/member/service";
import { newestPaymentId } from "@/features/settlement/formState";
import type { Settlement } from "@/features/settlement/service";
import { PartPaymentForm } from "@/features/settlement/PartPaymentForm";
import { SettleForm } from "@/features/settlement/SettleForm";
import { SettleHeading, SettleLines } from "@/features/settlement/SettleLines";
import type { CurrencyCode } from "@/lib/currency";
import { formatAmount } from "@/lib/money";
import { settleHeading, type BalanceView } from "./balanceView";
import { FoldedList } from "./FoldedList";

export type WhoPaysWhomCardProps = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly Member[];
  view: BalanceView;
  /** Newest first, for Repeat… next to Add expense. */
  expenses: readonly Expense[];
  /** Newest first: each line's form says which payment this page has seen. */
  settlements: readonly Settlement[];
};

/**
 * The group page's hero, once the group has an expense or a payment (Get
 * started stands in before that): how many payments settle everything, the
 * group's one main "Add expense" (on phones a bar at the bottom of the
 * screen), then each payment (who pays whom, in ink)
 * as one row (initials "A → B", the names (wrapping, never cut), the amount as a right-aligned
 * column, "65,000 MMK" with the currency small and muted; on phones the
 * names sit over the amount) with its own "Mark as paid" button ("Mark
 * paid" on phones; SettleForm, SettleLines); 5 or more show the first 3
 * and "Show all" (FoldedList). Under them, "Paid only part of it…"
 * (PartPaymentForm). Each
 * member's net is in the Members tab (MembersSection).
 */
export function WhoPaysWhomCard({
  groupId,
  currency,
  members,
  view,
  expenses,
  settlements,
}: WhoPaysWhomCardProps) {
  const count = view.transfers.length;
  // The amount is in the key, so a line paid in part gets a new SettleForm. The
  // same key can come back after a later expense.
  const lines = view.transfers.map((transfer) => ({
    transfer,
    key: `${transfer.from.id}-${transfer.to.id}-${transfer.amount.amount}`,
  }));
  return (
    <SettleLines linesKey={lines.map(({ key }) => key).join()}>
      <section
        aria-label="Who pays whom"
        className="flex flex-col gap-4 rounded-card bg-surface p-4 shadow-card sm:p-6 forced-colors:border"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-col gap-1">
            <SettleHeading>{settleHeading(count)}</SettleHeading>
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
              phoneBar
            />
          )}
        </div>
        {count > 0 && (
          <FoldedList
            label="Who pays whom"
            rows={lines.map(({ transfer, key }) => ({
              key,
              content: (
                <>
                  {/* Decoration: the names say the same. Dropped under 360px, where
                      the names and amount need the room. */}
                  <span
                    aria-hidden="true"
                    className="flex shrink-0 items-center max-[359px]:hidden"
                  >
                    <Initials name={transfer.from.name} tone="owe" />
                    <span className="text-muted">
                      <ArrowRightIcon />
                    </span>
                    <Initials name={transfer.to.name} tone="owed" />
                  </span>
                  {/* Names are never cut: the line wraps between the names and
                      "pays", never inside a name that fits a line (inline-block),
                      and only a name longer than the line breaks inside. From sm
                      up the amount is its own right-aligned column (`contents`:
                      one element still holds the text "A pays B amount"); on
                      phones the names sit over the amount, so neither squeezes
                      the other out; only a huge amount on a narrow phone breaks
                      onto a second line. */}
                  <span className="flex min-w-0 flex-1 flex-col sm:contents">
                    <span className="text-sm break-words text-ink sm:min-w-0 sm:flex-1 sm:text-base">
                      <span className="inline-block max-w-full">
                        {transfer.from.name}
                      </span>{" "}
                      <span className="text-muted">pays</span>{" "}
                      <span className="inline-block max-w-full">
                        {transfer.to.name}
                      </span>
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
                    lastPaymentId={newestPaymentId(
                      settlements,
                      transfer.from.id,
                      transfer.to.id,
                    )}
                  />
                </>
              ),
            }))}
          />
        )}
        {/* Also with no lines: its dialog closes after the last one is paid. */}
        <PartPaymentForm
          groupId={groupId}
          currency={currency}
          lines={view.transfers.map(({ from, to, amount }) => ({
            from,
            to,
            amount,
            lastPaymentId: newestPaymentId(settlements, from.id, to.id),
          }))}
        />
      </section>
    </SettleLines>
  );
}
