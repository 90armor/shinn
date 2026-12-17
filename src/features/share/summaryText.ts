import {
  settleHeading,
  type BalanceTransfer,
} from "@/features/balance/balanceView";
import type { Expense } from "@/features/expense/service";
import { formatShortDate } from "@/lib/calendar";
import { formatMoney, type Money } from "@/lib/money";
import { splitExpense } from "@/lib/split";

/** Splits the text into blocks, as in the mockup (B-Summary). */
const RULE = "━━━━━━━━━━━━━━";

function footer(link: string): string[] {
  return [RULE, `Split with Shinn · ${link}`];
}

/**
 * "This expense", plain text to paste into a chat: the description and date,
 * who paid and the total, how it was split (equal and shares only; exact
 * amounts speak for themselves), one `name · note · amount` line per person
 * (the note only on exact splits), then "PAY <payer>" with everyone else's
 * share above 0. Shares come from `splitExpense`, so they match the balance.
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
  const people = participants.map((member) => ({
    name: member.name,
    isPayer: member.id === payer.id,
    note: noteOf.get(member.id) ?? null,
    share: shareOf.get(member.id) ?? zero,
  }));
  const owing = people.filter((p) => !p.isPayer && p.share.amount > 0n);

  const lines = [
    `${(expense.description ?? "Expense").toUpperCase()} · ${formatShortDate(expense.date)}`,
    `Paid by ${payer.name} · Total ${formatMoney(amount)}`,
  ];
  if (split.mode === "equal") {
    lines.push(`Split equally between ${participants.length}`);
  } else if (split.mode === "shares") {
    lines.push("Split by shares");
  }
  lines.push(RULE);
  for (const p of people) {
    lines.push(
      [p.name, p.note, formatMoney(p.share)].filter(Boolean).join(" · "),
    );
  }
  if (owing.length > 0) {
    lines.push(
      RULE,
      `PAY ${payer.name.toUpperCase()}`,
      owing.map((p) => `${p.name} ${formatMoney(p.share)}`).join(" · "),
    );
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
 * "Who pays whom", plain text to paste into a chat: the group, one `from → to  amount` line per payment, then the card's
 * heading ("2 payments settle everything." / "Everyone is settled up.").
 * No "Up to <date>" line (mockup): the balance also counts payments recorded
 * after the newest expense's date, so that date would be wrong.
 */
export function whoPaysWhomSummaryText({
  groupName,
  transfers,
  link,
}: WhoPaysWhomSummaryInput): string {
  const lines = [`${groupName.toUpperCase()} · who pays whom`, RULE];
  if (transfers.length > 0) {
    for (const t of transfers) {
      lines.push(`${t.from.name} → ${t.to.name}  ${formatMoney(t.amount)}`);
    }
    lines.push(RULE);
  }
  lines.push(`${settleHeading(transfers.length)}.`);
  return [...lines, ...footer(link)].join("\n");
}
