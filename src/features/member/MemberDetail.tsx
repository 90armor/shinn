"use client";

import { AmountText } from "@/components/AmountText";
import type { BalanceTransfer } from "@/features/balance/balanceView";
import { FoldedList, shownCount } from "@/features/balance/FoldedList";
import { memberBreakdown } from "@/features/balance/memberBreakdown";
import { memberStatus } from "@/features/balance/memberStatus";
import { useLocalToday } from "@/features/expense/browserClock";
import { NO_DESCRIPTION_TEXT } from "@/features/expense/RepeatList";
import type { Expense } from "@/features/expense/service";
import type { Settlement } from "@/features/settlement/service";
import { formatShortDate } from "@/lib/calendar";
import { cx } from "@/lib/cx";
import { formatAmount, formatMoney, isZero, type Money } from "@/lib/money";

export type MemberDetailProps = {
  memberId: string;
  /** The member's net, as the balance shows it. */
  net: Money;
  /** The group's expenses and payments, newest first, and who pays whom. */
  expenses: readonly Expense[];
  settlements: readonly Settlement[];
  transfers: readonly BalanceTransfer[];
};

/**
 * The member dialog's first view (its title is the name): why they owe or
 * get back this much. The amount, their who-pays-whom lines as chips (5 or
 * more: 3 and "and N more"; the card has them all), the sum it comes from,
 * and the expenses they are in with their own share (FoldedList: 5 or more
 * show 3 and "Show all"). MemberItem renders it only while open.
 */
export function MemberDetail({
  memberId,
  net,
  expenses,
  settlements,
  transfers,
}: MemberDetailProps) {
  const thisYear = useLocalToday().slice(0, 4);
  const status = memberStatus(net);
  const own = memberBreakdown({
    memberId,
    currency: net.currency,
    expenses,
    settlements,
  });
  const lines = transfers.filter(
    ({ from, to }) => from.id === memberId || to.id === memberId,
  );
  const shownLines = lines.slice(0, shownCount(lines.length, false));
  const moreLines = lines.length - shownLines.length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <p className={cx("text-sm", status.className)}>{status.label}</p>
        {status.amount && (
          <p className="text-4xl font-semibold tabular-nums [overflow-wrap:anywhere] max-[359px]:text-3xl">
            {formatAmount(status.amount)}{" "}
            <span className="text-lg font-medium text-muted">
              {net.currency}
            </span>
          </p>
        )}
        {lines.length > 0 && (
          <p className="flex max-w-full flex-wrap items-center justify-center gap-2 text-xs font-semibold">
            {shownLines.map(({ from, to, amount }) => (
              <span
                key={`${from.id}-${to.id}-${amount.amount}`}
                className="max-w-full min-w-0 rounded-full bg-field px-3 py-1 break-words"
              >
                {from.id === memberId
                  ? `Pays ${to.name} ${formatMoney(amount)}`
                  : `${from.name} pays ${formatMoney(amount)}`}
              </span>
            ))}
            {moreLines > 0 && (
              <span className="text-muted">{`and ${moreLines} more`}</span>
            )}
          </p>
        )}
      </div>
      <section className="flex flex-col gap-1 border-t border-border pt-4">
        <h3 className="font-semibold">How it adds up</h3>
        <dl className="flex flex-col">
          <SumRow label="Paid for expenses" sign="+" money={own.paid} />
          <SumRow label="Own share" sign="−" money={own.share} />
          {!isZero(own.made) && (
            <SumRow label="Payments made" sign="+" money={own.made} />
          )}
          {!isZero(own.received) && (
            <SumRow label="Payments received" sign="−" money={own.received} />
          )}
          <div className="mt-1 flex flex-wrap justify-between gap-x-3 border-t border-border pt-2.5 font-semibold">
            <dt>{TOTAL_LABEL[status.label]}</dt>
            <dd className="ml-auto">
              <AmountText money={status.amount ?? net} />
            </dd>
          </div>
        </dl>
      </section>
      {expenses.length > 0 && (
        <section className="flex flex-col gap-2 border-t border-border pt-4">
          {own.expenses.length === 0 ? (
            <p className="text-muted">Not in any expense yet.</p>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold">
                  {`In ${own.expenses.length} of ${expenses.length} ${expenses.length === 1 ? "expense" : "expenses"}`}
                </h3>
                <span className="shrink-0 text-sm text-muted">Own share</span>
              </div>
              <FoldedList
                label="Expenses, with their own share"
                rows={own.expenses.map(({ expense, share }) => ({
                  key: expense.id,
                  content: (
                    <>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-medium break-words">
                          {expense.description ?? NO_DESCRIPTION_TEXT}
                        </span>{" "}
                        <span className="text-xs break-words text-muted">
                          {`${dayText(expense.date, thisYear)} · ${
                            expense.payer.id === memberId
                              ? `paid ${formatMoney(expense.amount)}`
                              : `${expense.payer.name} paid`
                          }`}
                        </span>
                      </span>{" "}
                      <AmountText money={share} className="font-semibold" />
                    </>
                  ),
                }))}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}

const TOTAL_LABEL = {
  owes: "Owes",
  "gets back": "Gets back",
  "settled up": "Settled up",
} as const;

/** One line of the sum. The sign is only here: a sum needs it, a row does not. */
function SumRow({
  label,
  sign,
  money,
}: {
  label: string;
  sign: "+" | "−";
  money: Money;
}) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3 py-1.5">
      <dt className="text-muted">{label}</dt>
      <dd className="ml-auto tabular-nums">
        {isZero(money) ? "0" : `${sign} ${formatAmount(money)}`}
      </dd>
    </div>
  );
}

/** "Sat 19 Dec", with the year unless it is this year's. */
function dayText(date: string, thisYear: string): string {
  const year = date.slice(0, 4);
  const day = formatShortDate(date);
  return year === thisYear ? day : `${day} ${Number(year)}`;
}
