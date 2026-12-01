import type { Member } from "@/features/member/service";
import { formatMoney } from "@/lib/money";
import { formatRelativeTime } from "@/lib/time";
import type { Settlement } from "./service";
import { UndoPaymentForm } from "./UndoPaymentForm";

export const NO_PAYMENTS_TEXT = "No payments recorded yet.";

export type PaymentsSectionProps = {
  groupId: string;
  members: readonly Member[];
  /** Newest first, as listSettlements returns them. */
  settlements: readonly Settlement[];
  /** Request time, from the page (after connection()), so this stays pure. */
  now: Date;
};

/**
 * Recorded payments ("Mark as paid"), newest first, each with an Undo button
 * + confirm Modal. Names come from the members the page already loaded: a
 * member with a payment can't be removed (FK Restrict), so every id is there.
 * On the page, data where one is missing never reaches this section
 * (toBalanceView throws first); "Unknown member" only keeps this component
 * from crashing when rendered on its own. A list keyed by id, so each Undo
 * form's state stays with its payment.
 */
export function PaymentsSection({
  groupId,
  members,
  settlements,
  now,
}: PaymentsSectionProps) {
  const names = new Map(members.map((member) => [member.id, member.name]));
  const name = (id: string) => names.get(id) ?? "Unknown member";

  return (
    <section aria-labelledby="payments-heading" className="flex flex-col gap-4">
      <h2 id="payments-heading" className="text-lg font-semibold">
        Payments
      </h2>
      {settlements.length === 0 ? (
        <p className="text-muted">{NO_PAYMENTS_TEXT}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {settlements.map((settlement) => {
            const line = `${name(settlement.fromId)} paid ${name(settlement.toId)} ${formatMoney(settlement.amount)}`;
            const instant = settlement.createdAt.toISOString();
            return (
              <li
                key={settlement.id}
                className="flex items-center justify-between gap-4 py-1"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="min-w-0 break-words">{line}</span>
                  <time
                    dateTime={instant}
                    title={instant}
                    className="text-sm text-muted"
                  >
                    {formatRelativeTime(settlement.createdAt, now)}
                  </time>
                </div>
                <UndoPaymentForm
                  groupId={groupId}
                  settlementId={settlement.id}
                  line={line}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
