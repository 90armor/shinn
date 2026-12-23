import type { BalanceTransfer } from "@/features/balance/balanceView";
import {
  memberStatus,
  type MemberStatus,
} from "@/features/balance/memberStatus";
import type { Money } from "@/lib/money";

export type YouLine = {
  /** "You owe", "You get back" or "You're settled up". */
  words: string;
  /** Always positive; null when settled up. */
  amount: Money | null;
  /** The colour of the words; the amount stays ink, as in the Members tab. */
  className: string;
  /** The Initials tone. */
  tone: MemberStatus["tone"];
  /** The line under it: "Pay Aung", "From 3 people", "Nothing to pay". */
  detail: string;
};

/** A member's net and who-pays-whom lines, said to that member. */
export function youLine(
  memberId: string,
  net: Money,
  transfers: readonly BalanceTransfer[],
): YouLine {
  const { label, amount, tone } = memberStatus(net);
  switch (label) {
    case "owes": {
      const to = transfers.filter(({ from }) => from.id === memberId);
      return {
        words: "You owe",
        amount,
        className: "text-owe",
        tone,
        detail: `Pay ${people(to.map((transfer) => transfer.to.name))}`,
      };
    }
    case "gets back": {
      const from = transfers.filter(({ to }) => to.id === memberId);
      return {
        words: "You get back",
        amount,
        className: "text-owed",
        tone,
        detail: `From ${people(from.map((transfer) => transfer.from.name))}`,
      };
    }
    case "settled up":
      return {
        words: "You're settled up",
        amount,
        className: "",
        tone,
        detail: "Nothing to pay",
      };
  }
}

function people(names: readonly string[]): string {
  return names.length > 2 ? `${names.length} people` : names.join(" and ");
}

/** From this many members on, the card shows only the first names. */
const FOLD_FROM = 9;
const FOLDED_NAMES = 6;

/** How many names "Who are you?" shows: up to 8 whole, else 6 until opened. */
export function shownNames(total: number, expanded: boolean): number {
  return expanded || total < FOLD_FROM ? total : FOLDED_NAMES;
}
