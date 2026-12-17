import { cx } from "@/lib/cx";
import { formatAmount, type Money } from "@/lib/money";

/** "65,000 MMK": the amount in tabular figures, the currency small and muted. */
export function AmountText({
  money,
  className,
}: {
  money: Money;
  className?: string;
}) {
  return (
    <span className={cx("tabular-nums whitespace-nowrap", className)}>
      {formatAmount(money)}{" "}
      <span className="text-xs font-medium text-muted">{money.currency}</span>
    </span>
  );
}
