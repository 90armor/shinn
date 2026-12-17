import type { Money } from "@/lib/money";
import { splitExpense } from "@/lib/split";
import type { Expense, ExpenseMember } from "./service";

/**
 * How an expense is split, short, for its Expenses list row: "split 4 ways"
 * (equal), "for Aung" (equal, one person), "split by amount" (exact),
 * "split by shares".
 */
export function splitShort({ split, participants }: Expense): string {
  if (split.mode === "exact") return "split by amount";
  if (split.mode === "shares") return "split by shares";
  return participants.length === 1
    ? `for ${participants[0].name}`
    : `split ${participants.length} ways`;
}

/**
 * How an expense is split, for the Expense detail chip: "Split equally ·
 * 3 people", "Split by amount · 2 people", "Split by shares · 1 person".
 */
export function splitLong({ split, participants }: Expense): string {
  const how =
    split.mode === "equal"
      ? "Split equally"
      : split.mode === "exact"
        ? "Split by amount"
        : "Split by shares";
  const count = participants.length;
  return `${how} · ${count} ${count === 1 ? "person" : "people"}`;
}

export type PersonShare = Readonly<{
  member: ExpenseMember;
  /** What this person's part of the expense is. */
  share: Money;
  /** An exact split's note ("Latte"), or a shares split's "2 shares"; else null. */
  detail: string | null;
}>;

/**
 * Each sharing person's part of the expense, in member order: the balance's
 * own split (equal remainders, largest remainder for shares), so the detail
 * view shows what the balance counts.
 */
export function personShares(expense: Expense): PersonShare[] {
  const shareOf = new Map(
    splitExpense(expense.amount, expense.split).map((part) => [
      part.participantId,
      part.share,
    ]),
  );
  const { split } = expense;
  const partOf = new Map(
    split.mode === "equal"
      ? []
      : split.parts.map((part) => [part.participantId, part]),
  );
  return expense.participants.map((member) => {
    const part = partOf.get(member.id);
    let detail: string | null = null;
    if (split.mode === "shares" && part) {
      detail = `${part.value} ${part.value === 1n ? "share" : "shares"}`;
    } else if (part && "note" in part && part.note) {
      detail = part.note;
    }
    return {
      member,
      share: shareOf.get(member.id) ?? {
        amount: 0n,
        currency: expense.amount.currency,
      },
      detail,
    };
  });
}
