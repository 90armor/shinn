import type { CurrencyCode } from "@/lib/currency";
import { memberStatus, youWords } from "@/features/balance/memberStatus";
import type { MemberBalance } from "@/features/balance/balanceView";
import { formatMoney, sumMoney, type Money } from "@/lib/money";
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
  /**
   * What the pill says to each member, by member id; empty unless status is
   * settle. All of them, because the question is
   * about groups only, with no word of who asks (docs/decisions/groups-members.md › Who are you).
   */
  standings: Readonly<Record<string, OverviewPill>>;
}>;

/** The pill's words, and the status that gives it its colours. */
export type OverviewPill = Readonly<{
  status: "empty" | "settle" | "settled";
  label: string;
}>;

export type GroupOverviewInput = Readonly<{
  currency: CurrencyCode;
  memberCount: number;
  expenseAmounts: readonly Money[];
  settlements: readonly unknown[];
  transferCount: number;
  members: readonly Pick<MemberBalance, "id" | "net">[];
}>;

/** Builds a row's overview from what the service loaded. */
export function toGroupOverview({
  currency,
  memberCount,
  expenseAmounts,
  settlements,
  transferCount,
  members,
}: GroupOverviewInput): GroupOverview {
  const summary = groupSummaryLine(
    currency,
    memberCount,
    sumMoney(expenseAmounts, currency),
  );
  // The group page's Get started rule: payments left after every expense
  // was deleted still count, so the balance decides.
  if (showGetStarted({ expenses: expenseAmounts, settlements })) {
    return { summary, status: "empty", toSettle: 0, standings: {} };
  }
  if (transferCount === 0) {
    return { summary, status: "settled", toSettle: 0, standings: {} };
  }
  return {
    summary,
    status: "settle",
    toSettle: transferCount,
    standings: Object.fromEntries(
      members.map(({ id, net }) => [id, standing(net)]),
    ),
  };
}

/** "You owe 17,250 MMK", "You get back 20.00 USD", "You're settled up". */
function standing(net: Money): OverviewPill {
  const { label, amount } = memberStatus(net);
  const words = youWords(label);
  return {
    status: label === "owes" ? "settle" : "settled",
    label: amount ? `${words} ${formatMoney(amount)}` : words,
  };
}

/**
 * The status pill. While payments are left: what `me` (this device's answer
 * to "Who are you?") owes or gets back, or "3 to settle" with no answer, a
 * hidden question, or a member removed since. Else "Settled up" or "No
 * expenses yet".
 */
export function overviewPill(
  { status, toSettle, standings }: GroupOverview,
  me: string | null | undefined,
): OverviewPill {
  switch (status) {
    case "settle":
      return me && Object.hasOwn(standings, me)
        ? standings[me]
        : { status, label: `${toSettle} to settle` };
    case "settled":
      return { status, label: "Settled up" };
    case "empty":
      return { status, label: "No expenses yet" };
  }
}
