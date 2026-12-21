import type { Member } from "@/features/member/service";
import { AmountText } from "@/components/AmountText";
import { DayGroups } from "@/components/DayGroups";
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
 * Recorded payments ("Mark as paid"), newest first under day headings
 * (DayGroups, as the Expenses list): "Bo Bo paid Aung" over
 * the relative time, the amount bold on the right (as in Expenses), an Undo button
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
    // No heading: the group page's Payments tab names this panel.
    <div className="flex flex-col gap-4">
      {settlements.length === 0 ? (
        <p className="text-muted">{NO_PAYMENTS_TEXT}</p>
      ) : (
        <DayGroups
          itemClassName="flex items-center gap-3 py-1"
          items={settlements.map((settlement) => {
            const who = `${name(settlement.fromId)} paid ${name(settlement.toId)}`;
            // The whole line, for the Undo button's name and its dialog.
            const line = `${who} ${formatMoney(settlement.amount)}`;
            const instant = settlement.createdAt.toISOString();
            return {
              key: settlement.id,
              instant,
              content: (
                <>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="min-w-0 break-words">{who}</span>
                    <time
                      dateTime={instant}
                      title={instant}
                      className="text-sm text-muted"
                    >
                      {formatRelativeTime(settlement.createdAt, now)}
                    </time>
                  </div>
                  {/* As the Expenses rows: bold, right-aligned, currency small. */}
                  <AmountText
                    money={settlement.amount}
                    className="font-semibold"
                  />
                  <UndoPaymentForm
                    groupId={groupId}
                    settlementId={settlement.id}
                    line={line}
                  />
                </>
              ),
            };
          })}
        />
      )}
    </div>
  );
}
