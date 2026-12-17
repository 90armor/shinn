import { negate, type Money } from "@/lib/money";

export type MemberStatus = {
  /** The words before the amount: "gets back", "owes" or "settled up". */
  label: "gets back" | "owes" | "settled up";
  /** The amount after the words, always positive; null when settled up. */
  amount: Money | null;
  className: string;
};

/**
 * A member's net as words + amount + token: "gets back 73,000 MMK",
 * "owes 27,000 MMK" or "settled up". The words carry the direction, so the
 * amount has no + or − sign; colour is never the only signal
 * (docs/DESIGN_SYSTEM.md).
 */
export function memberStatus(net: Money): MemberStatus {
  if (net.amount > 0n) {
    return {
      label: "gets back",
      amount: net,
      className: "font-medium text-owed",
    };
  }
  if (net.amount < 0n) {
    return {
      label: "owes",
      amount: negate(net),
      className: "font-medium text-owe",
    };
  }
  return { label: "settled up", amount: null, className: "text-muted" };
}
