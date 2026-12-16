import type { Money } from "./money";

/** One participant's part of a split expense. */
export type ParticipantShare = Readonly<{
  participantId: string;
  share: Money;
}>;

/** Plain code-unit order (like `<`), never locale-dependent. */
export function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Splits `total` equally between `participantIds`. With total = q × n + r,
 * everyone gets q and the first r ids in ascending order get one extra minor
 * unit, so shares sum exactly to `total` and differ by at most 1. The result
 * is sorted by participantId, whatever the input order.
 *
 * Throws on an empty list, a duplicate id or a negative total: callers pass
 * validated expenses, so these are programmer bugs (like a currency mismatch
 * in money.ts), not user input.
 */
export function splitEqually(
  total: Money,
  participantIds: readonly string[],
): ParticipantShare[] {
  if (total.amount < 0n) throw new Error("Cannot split a negative amount");
  if (participantIds.length === 0) {
    throw new Error("Cannot split between zero participants");
  }

  const ids = [...participantIds].sort(byCodeUnit);
  for (let i = 1; i < ids.length; i++) {
    if (ids[i] === ids[i - 1]) {
      throw new Error(`Duplicate participant id: ${ids[i]}`);
    }
  }

  const n = BigInt(ids.length);
  const q = total.amount / n;
  const r = total.amount % n;
  return ids.map((participantId, i) => ({
    participantId,
    share: { amount: BigInt(i) < r ? q + 1n : q, currency: total.currency },
  }));
}

/**
 * One participant's value in an unequal split: minor units of the expense's
 * currency (exact) or a whole share count (shares).
 */
export type SplitPart = Readonly<{ participantId: string; value: bigint }>;

/**
 * An exact part with its optional note: what the person had ("Latte").
 * Missing or null means no note. Not used by the balance.
 */
export type ExactPart = SplitPart & Readonly<{ note?: string | null }>;

/** How an expense is shared between its participants. */
export type ExpenseSplit =
  | Readonly<{ mode: "equal"; participantIds: readonly string[] }>
  | Readonly<{ mode: "exact"; parts: readonly ExactPart[] }>
  | Readonly<{ mode: "shares"; parts: readonly SplitPart[] }>;

/** The parts sorted by id; throws on an empty list or a duplicate id. */
function sortedParts(parts: readonly SplitPart[]): SplitPart[] {
  if (parts.length === 0) {
    throw new Error("Cannot split between zero participants");
  }
  const sorted = [...parts].sort((a, b) =>
    byCodeUnit(a.participantId, b.participantId),
  );
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].participantId === sorted[i - 1].participantId) {
      throw new Error(`Duplicate participant id: ${sorted[i].participantId}`);
    }
  }
  return sorted;
}

/**
 * Each participant owes exactly their value (minor units). The result is
 * sorted by participantId. A value of 0 is allowed (that participant owes
 * nothing).
 *
 * Throws on an empty list, a duplicate id, a negative value, or values that do
 * not sum to `total`: callers pass validated expenses, so these are programmer
 * bugs or corrupt data (like `splitEqually`).
 */
export function splitExact(
  total: Money,
  parts: readonly SplitPart[],
): ParticipantShare[] {
  const sorted = sortedParts(parts);
  let sum = 0n;
  for (const { participantId, value } of sorted) {
    if (value < 0n) {
      throw new Error(`Exact amount cannot be negative: ${participantId}`);
    }
    sum += value;
  }
  if (sum !== total.amount) {
    throw new Error(
      `Exact amounts sum to ${sum}, not the total ${total.amount}`,
    );
  }
  return sorted.map(({ participantId, value }) => ({
    participantId,
    share: { amount: value, currency: total.currency },
  }));
}

/**
 * Splits `total` in proportion to whole share counts (largest remainder).
 * With S = the sum of the shares, each participant first gets
 * floor(total × s / S). The leftover is fewer minor units than there are
 * participants; it goes one unit each to the largest remainders
 * (total × s mod S), ties to the lowest id (code-unit order). So the shares
 * sum exactly to `total`, each is within 1 unit of the exact proportion, and
 * equal shares give the same result as `splitEqually`. The result is sorted
 * by participantId, whatever the input order.
 *
 * Throws on an empty list, a duplicate id, a share below 1 or a negative
 * total: callers pass validated expenses, so these are programmer bugs or
 * corrupt data (like `splitEqually`).
 */
export function splitByShares(
  total: Money,
  parts: readonly SplitPart[],
): ParticipantShare[] {
  if (total.amount < 0n) throw new Error("Cannot split a negative amount");
  const sorted = sortedParts(parts);
  let sum = 0n;
  for (const { participantId, value } of sorted) {
    if (value < 1n) {
      throw new Error(`Share must be at least 1: ${participantId}`);
    }
    sum += value;
  }

  const amounts = sorted.map(({ value }) => (total.amount * value) / sum);
  const remainders = sorted.map(({ value }) => (total.amount * value) % sum);
  let leftover = total.amount - amounts.reduce((a, b) => a + b, 0n);
  // Indexes by remainder, largest first; the sort is stable and `sorted` is
  // in id order, so equal remainders keep the lowest id first.
  const order = sorted
    .map((_, i) => i)
    .sort((a, b) =>
      remainders[a] > remainders[b]
        ? -1
        : remainders[a] < remainders[b]
          ? 1
          : 0,
    );
  for (const i of order) {
    if (leftover === 0n) break;
    amounts[i] += 1n;
    leftover -= 1n;
  }

  return sorted.map(({ participantId }, i) => ({
    participantId,
    share: { amount: amounts[i], currency: total.currency },
  }));
}

/** Splits `total` by the expense's split mode; throws like the function it calls. */
export function splitExpense(
  total: Money,
  split: ExpenseSplit,
): ParticipantShare[] {
  switch (split.mode) {
    case "equal":
      return splitEqually(total, split.participantIds);
    case "exact":
      return splitExact(total, split.parts);
    case "shares":
      return splitByShares(total, split.parts);
    default: {
      // A mode added to ExpenseSplit but not handled here fails typecheck.
      const unhandled: never = split;
      throw new Error(
        `Unknown split mode: ${String((unhandled as { mode: unknown }).mode)}`,
      );
    }
  }
}
