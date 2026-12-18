import type { CurrencyCode } from "@/lib/currency";
import { sumMoney, type Money } from "@/lib/money";
import { groupSummaryLine, showGetStarted } from "./groupSummary";

/**
 * One row of the home page's groups list, beside the name and date: the
 * group header's summary line and where the group stands. Plain JSON, so the
 * server action can send it.
 */
export type GroupOverview = Readonly<{
  /** "MMK · 4 members · 188,000 spent" (groupSummaryLine, as in the group header). */
  summary: string;
  /** empty: no expenses and no payments; settle: payments still to make; settled: none. */
  status: "empty" | "settle" | "settled";
  /** Who-pays-whom payments still to make (0 unless status is settle). */
  toSettle: number;
}>;

export type GroupOverviewInput = Readonly<{
  currency: CurrencyCode;
  memberCount: number;
  expenseAmounts: readonly Money[];
  settlements: readonly unknown[];
  transferCount: number;
}>;

/** Builds a row's overview from what the service loaded. */
export function toGroupOverview({
  currency,
  memberCount,
  expenseAmounts,
  settlements,
  transferCount,
}: GroupOverviewInput): GroupOverview {
  const summary = groupSummaryLine(
    currency,
    memberCount,
    sumMoney(expenseAmounts, currency),
  );
  // The group page's Get started rule: payments left after every expense
  // was deleted still count, so the balance decides.
  if (showGetStarted({ expenses: expenseAmounts, settlements })) {
    return { summary, status: "empty", toSettle: 0 };
  }
  return transferCount > 0
    ? { summary, status: "settle", toSettle: transferCount }
    : { summary, status: "settled", toSettle: 0 };
}

/** The status pill's words: "3 to settle", "Settled up", "No expenses yet". */
export function overviewStatusLabel(overview: GroupOverview): string {
  switch (overview.status) {
    case "settle":
      return `${overview.toSettle} to settle`;
    case "settled":
      return "Settled up";
    case "empty":
      return "No expenses yet";
  }
}
