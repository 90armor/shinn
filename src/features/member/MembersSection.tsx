import { AmountText } from "@/components/AmountText";
import { Initials } from "@/components/Initials";
import type { MemberBalance } from "@/features/balance/balanceView";
import { memberStatus } from "@/features/balance/memberStatus";
import { cx } from "@/lib/cx";
import { AddMemberForm } from "./AddMemberForm";
import { expenseCounts } from "./expenseCounts";
import { RenameMemberForm } from "./RenameMemberForm";
import type { Member } from "./service";

export type MembersSectionProps = {
  groupId: string;
  members: readonly Member[];
  /** Each member's net (the balance view), shown in the row; by member id. */
  nets?: readonly MemberBalance[];
  /** The group's expenses, for "In 2 of 6 expenses"; none: no such line. */
  expenses?: Parameters<typeof expenseCounts>[0];
};

/**
 * The group page's Members tab: no heading (the tab names it). Each row shows
 * the member's initials, the name, "In N of M expenses" once there is an
 * expense, the member's net when `nets` is given ("gets back 73,000 MMK" /
 * "owes 27,000 MMK" / "settled up") and one "Rename" text button whose Modal
 * also holds Remove. "Add member" opens a separate Modal, so no Modal is ever
 * opened inside another.
 */
export function MembersSection({
  groupId,
  members,
  nets,
  expenses = [],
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
              <li
                key={member.id}
                className="flex min-h-14 items-center gap-3 py-2"
              >
                {/* Decoration: the name says the same. */}
                <span aria-hidden="true">
                  <Initials name={member.name} tone="neutral" />
                </span>
                {/* On phones the net sits under the name; from sm up it is
                    its own right-aligned column before Rename. */}
                <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                  <div className="flex min-w-0 flex-col sm:flex-1">
                    <span className="min-w-0 break-words">{member.name}</span>
                    {expenses.length > 0 && (
                      <span className="text-sm text-muted">
                        {`In ${countOf.get(member.id) ?? 0} of ${expenses.length} ${expenses.length === 1 ? "expense" : "expenses"}`}
                      </span>
                    )}
                  </div>
                  {status && (
                    <span
                      className={cx(
                        "text-sm sm:shrink-0 sm:text-right",
                        status.className,
                      )}
                    >
                      {status.label}
                      {status.amount && (
                        <>
                          {" "}
                          <AmountText money={status.amount} />
                        </>
                      )}
                    </span>
                  )}
                </div>
                {/* shrink-0: a long name can't squeeze the button below its
                    text width. */}
                <div className="shrink-0">
                  <RenameMemberForm
                    groupId={groupId}
                    memberId={member.id}
                    memberName={member.name}
                  />
                </div>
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
