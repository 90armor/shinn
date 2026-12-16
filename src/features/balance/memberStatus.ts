import { formatMoney, negate, type Money } from "@/lib/money";

/** U+2212, the minus sign (not the ASCII hyphen formatMoney uses). */
const MINUS = "−";

/**
 * A member's net as status text + signed amount + token. Colour is never the
 * only signal: owe/owed always come with "owes"/"is owed" and a sign
 * (docs/DESIGN_SYSTEM.md).
 */
export function memberStatus(net: Money): { text: string; className: string } {
  if (net.amount > 0n) {
    return {
      text: `is owed +${formatMoney(net)}`,
      className: "font-medium text-owed",
    };
  }
  if (net.amount < 0n) {
    return {
      text: `owes ${MINUS}${formatMoney(negate(net))}`,
      className: "font-medium text-owe",
    };
  }
  return { text: `settled up ${formatMoney(net)}`, className: "text-muted" };
}
