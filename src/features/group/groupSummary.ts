import type { CurrencyCode } from "@/lib/currency";

/** The line under the group name: "MMK · 4 members" ("1 member", "0 members"). */
export function groupSummaryLine(
  currency: CurrencyCode,
  memberCount: number,
): string {
  return `${currency} · ${memberCount} ${memberCount === 1 ? "member" : "members"}`;
}

/**
 * The Get started card replaces the Balance section only while the group has
 * no expenses and no payments. Payments left after every expense was deleted
 * keep the Balance, so the card never stands in for a balance.
 */
export function showGetStarted({
  expenses,
  settlements,
}: {
  expenses: readonly unknown[];
  settlements: readonly unknown[];
}): boolean {
  return expenses.length === 0 && settlements.length === 0;
}
