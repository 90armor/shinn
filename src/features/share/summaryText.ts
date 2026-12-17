import {
  settleHeading,
  type BalanceTransfer,
} from "@/features/balance/balanceView";
import type { Expense } from "@/features/expense/service";
import { formatShortDate } from "@/lib/calendar";
import { formatAmount, formatMoney, type Money } from "@/lib/money";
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
 * "This expense": the description and date, "<payer> paid <total>", how it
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
    for (const t of transfers) {
      lines.push(`${t.from.name} → ${t.to.name}  ${formatAmount(t.amount)}`);
    }
    lines.push(RULE);
  }
  lines.push(`${settleHeading(transfers.length)}.`);
  return [...lines, ...footer(link)].join("\n");
}
