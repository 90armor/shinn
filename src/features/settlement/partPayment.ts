import type { Me } from "@/features/member/me";
import {
  formatMoney,
  parseAmount,
  subtractMoney,
  type Money,
} from "@/lib/money";
import type { SettleLine } from "./formState";

/** One "Who pays whom" line, as the part payment form offers it. */
export type PartPaymentLine = SettleLine & {
  from: { id: string };
  to: { id: string };
  /** The newest payment between the two on this page, "" when none. */
  lastPaymentId: string;
};

/**
 * Names a line by its two members, who are on one line only: it stays the
 * same line when a part of it is paid.
 */
export function lineKey({ from, to }: PartPaymentLine): string {
  return `${from.id}:${to.id}`;
}

/**
 * The line a part payment starts on: the only one, or the only one this
 * device's user pays ("Who are you?"). "" when it must be asked.
 */
export function startLineKey(
  me: Me | "loading",
  lines: readonly PartPaymentLine[],
): string {
  const own =
    lines.length === 1 ? lines : lines.filter(({ from }) => from.id === me);
  return own.length === 1 ? lineKey(own[0]) : "";
}

/**
 * The line the form is about: the picked one, or `start` until one is picked.
 * A picked line that has gone since (the page was refreshed) leaves none, but
 * the only line left is always it: there are no pills to pick it with.
 */
export function chosenLine(
  picked: string | null,
  start: string,
  lines: readonly PartPaymentLine[],
): PartPaymentLine | undefined {
  if (lines.length === 1) return lines[0];
  return lines.find((line) => lineKey(line) === (picked ?? start));
}

/**
 * What is left of `line` once the typed amount is paid, or "–" while the text
 * is not an amount the line can take.
 */
export function leftToPay(line: Money, typed: string): string {
  const paid = parseAmount(typed, line.currency);
  if (!paid.ok || paid.value.amount <= 0n || paid.value.amount > line.amount) {
    return "–";
  }
  return formatMoney(subtractMoney(line, paid.value));
}
