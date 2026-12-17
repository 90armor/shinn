import type { CurrencyCode } from "@/lib/currency";
import { formatAmount, isZero, type Money } from "@/lib/money";

/**
 * The line under the group name: "MMK · 4 members · 188,000 spent" ("1
 * member", "0 members"). `spent` is the sum of the group's expenses; with
 * none (0) the "spent" part is left out.
 */
export function groupSummaryLine(
  currency: CurrencyCode,
  memberCount: number,
  spent?: Money,
): string {
  const members = `${currency} · ${memberCount} ${memberCount === 1 ? "member" : "members"}`;
  return spent && !isZero(spent)
    ? `${members} · ${formatAmount(spent)} spent`
    : members;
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
