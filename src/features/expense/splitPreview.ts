import type { CurrencyCode } from "@/lib/currency";
import { amountMaxMinorUnits, PARTICIPANTS_MAX } from "@/lib/limits";
import {
  formatAmount,
  formatMoney,
  parseAmount,
  type Money,
} from "@/lib/money";
import { splitByShares, splitEqually, type SplitPart } from "@/lib/split";
import type { AddExpenseFormValues } from "./formState";
import { readExactRow, readShareRow } from "./splitRows";

/** What the form shows about the split before it is saved. */
export type SplitPreview =
  | Readonly<{ mode: "equal"; text: string }>
  | Readonly<{ mode: "exact"; state: "left" | "over" | "done"; text: string }>
  /** Each member's amount, or "Not sharing", by member id. */
  | Readonly<{ mode: "shares"; byMember: ReadonlyMap<string, string> }>;

export type SplitPreviewValues = Pick<
  AddExpenseFormValues,
  | "amount"
  | "splitMode"
  | "participantIds"
  | "splitMemberIds"
  | "exactAmounts"
  | "shareCounts"
>;

/** The Amount field, or null when the server would refuse it. */
function readTotal(text: string, currency: CurrencyCode): Money | null {
  const parsed = parseAmount(text, currency);
  if (!parsed.ok) return null;
  const { amount } = parsed.value;
  return amount > 0n && amount <= amountMaxMinorUnits(currency)
    ? parsed.value
    : null;
}

/** How many people one expense can have, as the schema checks it. */
const canShare = (people: number) => people > 0 && people <= PARTICIPANTS_MAX;

/**
 * Each member's row as a number, blank as 0 (not sharing), in the order of
 * the hidden member ids; null when any row can't be read.
 */
function readRows(
  memberIds: readonly string[],
  rows: readonly string[],
  read: typeof readShareRow,
): SplitPart[] | null {
  const parts: SplitPart[] = [];
  for (const [i, participantId] of memberIds.entries()) {
    const text = (rows[i] ?? "").trim();
    const row = text === "" ? { ok: true as const, value: 0n } : read(text);
    if (!row.ok) return null;
    parts.push({ participantId, value: row.value });
  }
  return parts;
}

/**
 * The typed values as the amounts the server would save, from the same rules
 * (parseAmount, splitRows.ts, split.ts). Null, and so nothing shown, while
 * the amount or a row can't be read, or nobody or too many people share: never
 * a guess.
 */
export function splitPreview(
  values: SplitPreviewValues,
  currency: CurrencyCode,
): SplitPreview | null {
  const total = readTotal(values.amount, currency);
  if (total === null) return null;

  if (values.splitMode === "equal") {
    if (!canShare(values.participantIds.length)) return null;
    const shares = splitEqually(total, values.participantIds);
    // The extra units go to the first ones: the last has the smallest share.
    const most = shares[0].share;
    const least = shares[shares.length - 1].share;
    return {
      mode: "equal",
      text:
        least.amount === most.amount
          ? `${formatMoney(most)} each`
          : `${formatAmount(least)} or ${formatMoney(most)} each`,
    };
  }

  if (values.splitMode === "exact") {
    const parts = readRows(values.splitMemberIds, values.exactAmounts, (text) =>
      readExactRow(text, currency),
    );
    if (parts === null) return null;
    // Nobody yet is fine here: the whole amount is left.
    const sharing = parts.filter(({ value }) => value > 0n).length;
    if (sharing > PARTICIPANTS_MAX) return null;
    const left = parts.reduce((rest, { value }) => rest - value, total.amount);
    if (left === 0n) return { mode: "exact", state: "done", text: "Adds up" };
    const state = left > 0n ? "left" : "over";
    const amount = left > 0n ? left : -left;
    return {
      mode: "exact",
      state,
      text: `${formatMoney({ amount, currency })} ${state}`,
    };
  }

  if (values.splitMode === "shares") {
    const parts = readRows(
      values.splitMemberIds,
      values.shareCounts,
      readShareRow,
    );
    const sharing = parts?.filter(({ value }) => value > 0n) ?? [];
    if (!canShare(sharing.length)) return null;
    const byMember = new Map(
      values.splitMemberIds.map((id) => [id, "Not sharing"]),
    );
    for (const { participantId, share } of splitByShares(total, sharing)) {
      byMember.set(participantId, formatMoney(share));
    }
    return { mode: "shares", byMember };
  }

  return null;
}
