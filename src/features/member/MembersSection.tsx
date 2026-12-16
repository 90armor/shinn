import type { MemberBalance } from "@/features/balance/balanceView";
import { memberStatus } from "@/features/balance/memberStatus";
import { cx } from "@/lib/cx";
import { AddMemberForm } from "./AddMemberForm";
import { RemoveMemberForm } from "./RemoveMemberForm";
import { RenameMemberForm } from "./RenameMemberForm";
import type { Member } from "./service";

export type MembersSectionProps = {
  groupId: string;
  members: readonly Member[];
  /** Each member's net (the balance view), shown under the name; by member id. */
  nets?: readonly MemberBalance[];
};

/**
 * The group page's Members tab: no heading (the tab names it). Each row shows
 * the name, the member's net when `nets` is given ("is owed" / "owes" /
 * "settled up"), and its own Rename and Remove buttons, each with its own
 * Modal; "Add member" opens a separate Modal, so no Modal is ever opened
 * inside another.
 */
export function MembersSection({
  groupId,
  members,
  nets,
}: MembersSectionProps) {
  const netOf = new Map(nets?.map((balance) => [balance.id, balance.net]));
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
                className="flex items-center justify-between gap-4 py-2"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="min-w-0 break-words">{member.name}</span>
                  {status && (
                    <span className={cx("text-sm", status.className)}>
                      {status.text}
                    </span>
                  )}
                </div>
                {/* shrink-0: the row's flex item, so a long name can't squeeze
                    the buttons below their text width. */}
                <div className="flex shrink-0 gap-2">
                  <RenameMemberForm
                    groupId={groupId}
                    memberId={member.id}
                    memberName={member.name}
                  />
                  <RemoveMemberForm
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
