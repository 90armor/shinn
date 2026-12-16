import type { ReactNode } from "react";
import { AddExpenseForm } from "@/features/expense/AddExpenseForm";
import { AddMemberForm } from "@/features/member/AddMemberForm";
import { RenameMemberForm } from "@/features/member/RenameMemberForm";
import type { Member } from "@/features/member/service";
import type { CurrencyCode } from "@/lib/currency";
import { cx } from "@/lib/cx";

export type GetStartedCardProps = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly Member[];
};

/** The round step marker: ✓ (read as "Done") or the step number. */
function StepMarker({ done, number }: { done: boolean; number: number }) {
  return (
    <span className="inline-flex size-7 shrink-0 items-center justify-center">
      <span
        aria-hidden="true"
        className={cx(
          "inline-flex size-7 items-center justify-center rounded-full text-sm font-semibold",
          done
            ? "bg-owed-subtle text-owed"
            : "border-[1.5px] border-border-strong text-muted",
        )}
      >
        {done ? "✓" : number}
      </span>
      {done && <span className="sr-only">Done</span>}
    </span>
  );
}

function Step({
  marker,
  title,
  hint,
  children,
  action,
}: {
  marker: ReactNode;
  title: string;
  hint: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    // The marker stays beside the text on a phone; only the action wraps
    // below the text.
    <li className="flex items-start gap-4 border-b border-border py-4">
      {marker}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_15rem] flex-col gap-0.5">
          <span className="font-medium">{title}</span>
          <span className="text-sm text-muted">{hint}</span>
          {children}
        </div>
        {action}
      </div>
    </li>
  );
}

/**
 * Get started, on a group with no expenses and no payments (the page decides,
 * via showGetStarted): 1. who is in the group, as chips (tap to rename, then
 * "+ Add member"), 2. the first expense. Each chip and button opens the same
 * Modal form the sections below use. After the first expense the page's
 * refresh() renders the Balance in its place.
 */
export function GetStartedCard({
  groupId,
  currency,
  members,
}: GetStartedCardProps) {
  const hasMembers = members.length > 0;
  return (
    <section
      aria-labelledby="get-started-heading"
      className="flex flex-col gap-1 rounded-lg bg-surface p-6 shadow-card"
    >
      <h2 id="get-started-heading" className="text-lg font-semibold">
        Get started
      </h2>
      <p className="mb-2 text-sm text-muted">
        Two steps and everyone knows who owes whom.
      </p>
      <ol className="flex flex-col border-t border-border">
        <Step
          marker={<StepMarker done={hasMembers} number={1} />}
          title="Who is in the group"
          hint="You can add or rename anytime. Tap a name to rename."
        >
          {/* gap-3: each chip's 44px hit area reaches 6px past it (ChipButton). */}
          <div className="mt-2 flex flex-wrap gap-3">
            {members.map((member) => (
              // Keyed by id: RenameMemberForm's Modal state stays with its member.
              <RenameMemberForm
                key={member.id}
                trigger="chip"
                groupId={groupId}
                memberId={member.id}
                memberName={member.name}
              />
            ))}
            <AddMemberForm trigger="chip" groupId={groupId} />
          </div>
        </Step>
        <Step
          marker={<StepMarker done={false} number={2} />}
          title="Add the first expense"
          hint={
            hasMembers
              ? "Who paid, how much, and who it was for."
              : "Add a member first."
          }
          action={
            // No members: the service would reject any expense (the payer must be a member).
            hasMembers && (
              <AddExpenseForm
                groupId={groupId}
                currency={currency}
                members={members}
              />
            )
          }
        />
      </ol>
    </section>
  );
}
