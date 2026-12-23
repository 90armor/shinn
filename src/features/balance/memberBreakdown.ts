import { personShares } from "@/features/expense/expenseSummary";
import type { Expense } from "@/features/expense/service";
import type { Settlement } from "@/features/settlement/service";
import type { CurrencyCode } from "@/lib/currency";
import { addMoney, type Money } from "@/lib/money";

/** An expense the member paid or shares, with their own share (0: only paid). */
export type MemberExpense = Readonly<{ expense: Expense; share: Money }>;

export type MemberBreakdown = Readonly<{
  /** The full amounts of the expenses they paid. */
  paid: Money;
  /** Their shares of all expenses, added up. */
  share: Money;
  /** Recorded payments they made. */
  made: Money;
  /** Recorded payments they received. */
  received: Money;
  /** In the given order. */
  expenses: readonly MemberExpense[];
}>;

export type MemberBreakdownInput = Readonly<{
  memberId: string;
  currency: CurrencyCode;
  expenses: readonly Expense[];
  settlements: readonly Settlement[];
}>;

/**
 * Why a member's net is what it is: `paid − share + made − received` equals
 * the net from `computeNetBalances`. The parts come from the expenses and
 * payments only, never from the net, and the shares from the balance's own
 * split (`personShares`). Like the lib, throws on mixed currencies; the page's
 * data passed toBalanceView first, so that can't happen there.
 */
export function memberBreakdown({
  memberId,
  currency,
  expenses,
  settlements,
}: MemberBreakdownInput): MemberBreakdown {
  const zero: Money = { amount: 0n, currency };
  let paid = zero;
  let share = zero;
  const own: MemberExpense[] = [];
  for (const expense of expenses) {
    const isPayer = expense.payer.id === memberId;
    const part = personShares(expense).find(
      ({ member }) => member.id === memberId,
    );
    if (!isPayer && !part) continue;
    if (isPayer) paid = addMoney(paid, expense.amount);
    if (part) share = addMoney(share, part.share);
    own.push({ expense, share: part?.share ?? zero });
  }

  let made = zero;
  let received = zero;
  for (const { fromId, toId, amount } of settlements) {
    if (fromId === memberId) made = addMoney(made, amount);
    if (toId === memberId) received = addMoney(received, amount);
  }
  return { paid, share, made, received, expenses: own };
}
