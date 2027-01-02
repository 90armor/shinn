import {
  settleHeading,
  type BalanceTransfer,
} from "@/features/balance/balanceView";
import type { Expense } from "@/features/expense/service";
import { formatDay, formatShortDate } from "@/lib/calendar";
import { formatAmount, formatMoney, sumMoney, type Money } from "@/lib/money";
import { groupRuns } from "@/lib/runs";
import { splitExpense } from "@/lib/split";

/** Splits the text into blocks, as in the mockup (B-Summary). */
const RULE = "━━━━━━━━━━━━━━";

function footer(link: string): string[] {
  return [RULE, `Split with Shinn · ${link}`];
}

/*
 * Plain text for Viber / Messenger: no font size, bold or column alignment
 * survives a paste (chat fonts are proportional), so the layout is line
 * order only. Each person's amount sits right after their name, the part
 * people look for; the currency is shown once, on the total (or heading).
 */

/**
 * "Latest": the description and date, "<payer> paid <total>", how it
 * was split (equal and shares only; exact amounts speak for themselves),
 * then one `name  amount · note` line per person (the note only on exact
 * splits), the payer's own line marked "(paid)". Shares come from
 * `splitExpense`, so they match the balance.
 */
export function expenseSummaryText(expense: Expense, link: string): string {
  const { amount, payer, participants, split } = expense;
  const shareOf = new Map(
    splitExpense(amount, split).map((s) => [s.participantId, s.share]),
  );
  const noteOf = new Map(
    split.mode === "exact"
      ? split.parts.map((part) => [part.participantId, part.note ?? null])
      : [],
  );
  const zero: Money = { amount: 0n, currency: amount.currency };

  const lines = [
    `${(expense.description ?? "Expense").toUpperCase()} · ${formatShortDate(expense.date)}`,
    `${payer.name} paid ${formatMoney(amount)}`,
  ];
  if (split.mode === "equal") {
    lines.push(`Split equally between ${participants.length}`);
  } else if (split.mode === "shares") {
    lines.push("Split by shares");
  }
  lines.push(RULE);
  for (const member of participants) {
    const note = noteOf.get(member.id);
    const paid = member.id === payer.id ? " (paid)" : "";
    const share = formatAmount(shareOf.get(member.id) ?? zero);
    lines.push(`${member.name}  ${share}${note ? ` · ${note}` : ""}${paid}`);
  }
  return [...lines, ...footer(link)].join("\n");
}

export type WhoPaysWhomSummaryInput = Readonly<{
  groupName: string;
  /** In the who-pays-whom card's order. */
  transfers: readonly BalanceTransfer[];
  link: string;
}>;

/** One `from → to  amount` line per payment, in the card's order. */
function transferLines(transfers: readonly BalanceTransfer[]): string[] {
  return transfers.map(
    (t) => `${t.from.name} → ${t.to.name}  ${formatAmount(t.amount)}`,
  );
}

export type AllExpensesSummaryInput = WhoPaysWhomSummaryInput &
  Readonly<{
    /** At least one, in the Expenses list's order (newest first). */
    expenses: readonly Expense[];
  }>;

/**
 * "All expenses": the group and the currency, each day's date over one
 * `description  amount · <payer> paid` line per expense (a blank line between
 * days), the total, then who pays whom. Payments already made are in who pays whom, not listed.
 */
export function allExpensesSummaryText({
  groupName,
  expenses,
  transfers,
  link,
}: AllExpensesSummaryInput): string {
  const { currency } = expenses[0].amount;
  const total = sumMoney(
    expenses.map((expense) => expense.amount),
    currency,
  );
  // The days of the Expenses list; the year when it is not the newest one's.
  const days = groupRuns(expenses, (expense) => expense.date).map(
    ([date, ofDay]) => [
      formatDay(date, expenses[0].date),
      ...ofDay.map(
        ({ description, amount, payer }) =>
          `${description ?? "Expense"}  ${formatAmount(amount)} · ${payer.name} paid`,
      ),
    ],
  );
  return [
    `${groupName.toUpperCase()} · all expenses (${currency})`,
    RULE,
    ...days.flatMap((day, index) => (index > 0 ? ["", ...day] : day)),
    RULE,
    `Total  ${formatAmount(total)}`,
    RULE,
    ...transferLines(transfers),
    `${settleHeading(transfers.length)}.`,
    ...footer(link),
  ].join("\n");
}

/**
 * "Who pays whom": the group (with the currency, when there is a payment),
 * one `from → to  amount` line per payment, then the card's heading
 * ("2 payments settle everything." / "Everyone is settled up.").
 * No "Up to <date>" line (mockup): the balance also counts payments recorded
 * after the newest expense's date, so that date would be wrong.
 */
export function whoPaysWhomSummaryText({
  groupName,
  transfers,
  link,
}: WhoPaysWhomSummaryInput): string {
  const currency = transfers[0]?.amount.currency;
  const lines = [
    `${groupName.toUpperCase()} · who pays whom${currency ? ` (${currency})` : ""}`,
    RULE,
  ];
  if (transfers.length > 0) {
    lines.push(...transferLines(transfers), RULE);
  }
  lines.push(`${settleHeading(transfers.length)}.`);
  return [...lines, ...footer(link)].join("\n");
}
