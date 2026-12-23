import { AmountText } from "@/components/AmountText";
import { Initials } from "@/components/Initials";
import type {
  BalanceTransfer,
  MemberBalance,
} from "@/features/balance/balanceView";
import { memberStatus } from "@/features/balance/memberStatus";
import type { Expense } from "@/features/expense/service";
import type { Settlement } from "@/features/settlement/service";
import { cx } from "@/lib/cx";
import { AddMemberForm } from "./AddMemberForm";
import { expenseCounts } from "./expenseCounts";
import { MemberItem } from "./MemberItem";
import type { Member } from "./service";

export type MembersSectionProps = {
  groupId: string;
  members: readonly Member[];
  /** Each member's net (the balance view), shown in the row; by member id. */
  nets?: readonly MemberBalance[];
  /** The group's expenses, for "In 2 of 6 expenses"; none: no such line. */
  expenses?: readonly Expense[];
  /** The recorded payments and who pays whom, for a member's detail. */
  settlements?: readonly Settlement[];
  transfers?: readonly BalanceTransfer[];
};

/**
 * The group page's Members tab: no heading (the tab names it). Each row is
 * one button (MemberItem) with the member's initials, the name, "In N of M
 * expenses" once there is an expense, the member's net when `nets` is given
 * (the amount bold and right-aligned as in Expenses, "gets back" / "owes"
 * small under it, or "settled up")
 * and a chevron; it opens why they owe or get back that (MemberDetail), with
 * Rename and Remove…, or "Edit member" with no `nets`. "Add member" opens
 * a separate Modal, so no Modal is ever opened inside another.
 */
export function MembersSection({
  groupId,
  members,
  nets,
  expenses = [],
  settlements = [],
  transfers = [],
}: MembersSectionProps) {
  const netOf = new Map(nets?.map((balance) => [balance.id, balance.net]));
  const countOf = expenseCounts(expenses);
  return (
    <div className="flex flex-col gap-4">
      {members.length === 0 ? (
        <p className="text-muted">No members yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {members.map((member) => {
            const net = netOf.get(member.id);
            const status = net && memberStatus(net);
            return (
              <li key={member.id}>
                <MemberItem
                  groupId={groupId}
                  memberId={member.id}
                  memberName={member.name}
                  detail={
                    net ? { net, expenses, settlements, transfers } : undefined
                  }
                >
                  {/* Decoration: the name says the same. Tinted like Who
                      pays whom (owes clay, gets back green, settled grey);
                      the words under the amount say it too. */}
                  <span aria-hidden="true">
                    <Initials
                      name={member.name}
                      tone={status ? status.tone : "neutral"}
                    />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="min-w-0 break-words">{member.name}</span>{" "}
                    {expenses.length > 0 && (
                      <span className="text-sm text-muted">
                        {`In ${countOf.get(member.id) ?? 0} of ${expenses.length} ${expenses.length === 1 ? "expense" : "expenses"}`}
                      </span>
                    )}
                  </span>{" "}
                  {/* As the Expenses rows: the amount bold and right-aligned,
                      the words small in the money colour under it. In the DOM
                      the words come first (flex-col-reverse), so it reads
                      "owes 2.30 USD". Settled up: the muted words alone. */}
                  {status && (
                    <span className="flex shrink-0 flex-col-reverse items-end text-right">
                      <span
                        className={cx(
                          status.amount ? "text-xs" : "text-sm",
                          status.className,
                        )}
                      >
                        {status.label}
                      </span>
                      {status.amount && (
                        <>
                          {" "}
                          <AmountText
                            money={status.amount}
                            className="font-semibold"
                          />
                        </>
                      )}
                    </span>
                  )}
                </MemberItem>
              </li>
            );
          })}
        </ul>
      )}
      <div>
        <AddMemberForm groupId={groupId} />
      </div>
    </div>
  );
}
