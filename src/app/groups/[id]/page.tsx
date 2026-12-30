import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import {
  BillIcon,
  ClockIcon,
  PaymentsIcon,
  UsersIcon,
} from "@/components/Icons";
import { ActivitySection } from "@/features/activity/ActivitySection";
import { listActivity } from "@/features/activity/service";
import { toBalanceView } from "@/features/balance/balanceView";
import { WhoPaysWhomCard } from "@/features/balance/WhoPaysWhomCard";
import {
  AddExpenseForm,
  RepeatButton,
} from "@/features/expense/AddExpenseForm";
import { ExpensesSection } from "@/features/expense/ExpensesSection";
import {
  listDeletedExpenses,
  listExpenses,
  purgeDeletedExpenses,
} from "@/features/expense/service";
import { DeletedGroupPage } from "@/features/group/DeletedGroupPage";
import { GetStartedCard } from "@/features/group/GetStartedCard";
import { GroupHeader } from "@/features/group/GroupHeader";
import { GroupPageSkeleton } from "@/features/group/GroupPageSkeleton";
import {
  GroupScreens,
  GroupTabs,
  HomeCards,
  ScreenHeading,
} from "@/features/group/GroupScreens";
import {
  groupSummaryLine,
  showGetStarted,
} from "@/features/group/groupSummary";
import { groupTitle } from "@/features/group/groupTitle";
import { KeepGroupCurrent } from "@/features/group/KeepGroupCurrent";
import { RememberGroup } from "@/features/group/RememberGroup";
import {
  getDeletedGroup,
  getGroup,
  getGroupsUpdatedAt,
  purgeDeletedGroups,
} from "@/features/group/service";
import { MembersSection } from "@/features/member/MembersSection";
import { listMembers } from "@/features/member/service";
import { YouCard } from "@/features/member/YouCard";
import { PaymentsSection } from "@/features/settlement/PaymentsSection";
import { listSettlements } from "@/features/settlement/service";
import { sumMoney } from "@/lib/money";
import { getDb } from "@/server/db";

// generateMetadata and the page share one load per request (and one
// "[group] getGroup failed" log line on a DB error), via React cache
// (generate-metadata.md: React cache memoizes across generateMetadata and Pages).
// The last change is read before the group and all the page's other data: a
// change in between then makes KeepGroupCurrent refresh once more, and is
// never missed.
// connection() comes before the first query: Prisma calls crypto.randomUUID()
// for a group with many expenses, which Next.js reports as an error while
// prerendering (docs/decisions/forms-and-pages.md › Group page reads after
// connection()).
const loadGroup = cache(async (id: string) => {
  await connection();
  const lastChange = await getGroupsUpdatedAt(getDb(), [id]);
  const group = await getGroup(getDb(), id);
  const deleted =
    !group.ok && group.error.code === "NOT_FOUND"
      ? await loadDeletedGroup(id)
      : null;
  return { lastChange, group, deleted };
});

// No such group: a deleted one that can still be restored, or null (the 404).
// The clock is read only after connection() (see GroupDetails).
async function loadDeletedGroup(id: string) {
  await connection();
  await purgeDeletedGroups(getDb(), new Date());
  const deleted = await getDeletedGroup(getDb(), id);
  if (deleted.ok) return deleted.value;
  if (deleted.error.code === "NOT_FOUND") return null;
  throw new Error("Could not load the deleted group");
}

// The tab title is the group name. Reads params + the DB, so under Cache
// Components it runs at request time and streams in with the page
// (generate-metadata.md › With Cache Components). noindex comes from
// src/app/groups/layout.tsx.
export async function generateMetadata({
  params,
}: PageProps<"/groups/[id]">): Promise<Metadata> {
  const { id } = await params;
  const { group, deleted } = await loadGroup(id);
  return { title: groupTitle(group, deleted !== null) };
}

// Cache Components: `params` is request data and the group is user data, so the
// lookup runs per request inside <Suspense> (no "use cache"). The fallback is
// the prerendered shell. notFound() here streams the 404 UI with status 200 +
// noindex (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md › Status codes).
export default function GroupPage({
  params,
  searchParams,
}: PageProps<"/groups/[id]">) {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-6 sm:py-16">
      <Suspense
        // The page's shapes in grey while the group loads (GroupPageSkeleton).
        fallback={<GroupPageSkeleton />}
      >
        <GroupDetails params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function GroupDetails({
  params,
  searchParams,
}: {
  params: PageProps<"/groups/[id]">["params"];
  searchParams: PageProps<"/groups/[id]">["searchParams"];
}) {
  const { id } = await params;
  // createGroupAction redirects here with ?created=1 (the copied link never has it).
  const justCreated = (await searchParams).created === "1";
  const { lastChange, group: result, deleted: gone } = await loadGroup(id);

  if (!result.ok) {
    if (gone) {
      return (
        <DeletedGroupPage groupId={gone.id} restoreUntil={gone.restoreUntil} />
      );
    }
    // Malformed id or no such row: both are "not found" to the user, never a 500.
    if (
      result.error.code === "VALIDATION" ||
      result.error.code === "NOT_FOUND"
    ) {
      notFound();
    }
    // Details were logged by the service; the error boundary shows a generic page.
    throw new Error("Could not load group");
  }

  const group = result.value;
  // Missing: a DB error (logged), or a group created between the two reads.
  const updatedAt = lastChange.ok ? lastChange.value[group.id] : undefined;
  if (!updatedAt) throw new Error("Could not load the last change");
  // Expenses, then settlements, then members: every member id in a loaded
  // expense or settlement is then in the member list, because a member with
  // expenses or settlements can't be removed (FK Restrict). The balance relies
  // on this; an unknown id means corrupt data.
  // The group exists and its id is valid, so any failure here is UNEXPECTED (logged).
  const expenses = await listExpenses(getDb(), group.id);
  if (!expenses.ok) throw new Error("Could not load expenses");
  const settlements = await listSettlements(getDb(), group.id);
  if (!settlements.ok) throw new Error("Could not load settlements");
  const members = await listMembers(getDb(), group.id);
  if (!members.ok) throw new Error("Could not load members");
  // Derived from the rows above (no second query), so it matches the table.
  const balance = toBalanceView({
    groupId: group.id,
    currency: group.currency,
    members: members.value,
    expenses: expenses.value,
    settlements: settlements.value,
  });
  // Corrupt data: toBalanceView logged it; the error boundary shows a generic page.
  if (!balance.ok) throw new Error("Could not load balance");
  const activity = await listActivity(getDb(), group.id);
  if (!activity.ok) throw new Error("Could not load activity");
  // Cache Components: read the clock only at request time, after connection()
  // (node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md ›
  // Random values and timestamps). Passed down, so ActivitySection reads no clock.
  await connection();
  const now = new Date();
  // Copies past keeping go for good when a group page opens (and on deletes
  // and restores); a failure is logged and ignored. Then this group's list.
  await purgeDeletedExpenses(getDb(), now);
  await purgeDeletedGroups(getDb(), now);
  const deleted = await listDeletedExpenses(getDb(), group.id);
  if (!deleted.ok) throw new Error("Could not load deleted expenses");

  // Header, then the answer: Get started (no expenses and no payments yet) or
  // the who-pays-whom card with "Who are you?" / "You owe" over it (YouCard),
  // then the tabs, on phones a bar at the bottom, each tab a screen of its own
  // (GroupScreens). Get started opens on Members (who is in the group is its
  // step 1), and the first expense opens Expenses.
  const gettingStarted = showGetStarted({
    expenses: expenses.value,
    settlements: settlements.value,
  });
  return (
    <AddExpenseForm
      groupId={group.id}
      currency={group.currency}
      members={members.value}
      repeatFrom={expenses.value}
    >
      <GroupScreens gettingStarted={gettingStarted}>
        {/* Room below md for the floating tabs. */}
        <div className="flex w-full max-w-2xl flex-col gap-7 pb-20 md:pb-0">
          <GroupHeader
            groupId={group.id}
            name={group.name}
            currency={group.currency}
            summary={groupSummaryLine(
              group.currency,
              members.value.length,
              sumMoney(
                expenses.value.map((expense) => expense.amount),
                group.currency,
              ),
            )}
            newestExpense={expenses.value[0]}
            transfers={balance.value.transfers}
            justCreated={justCreated}
          />
          <KeepGroupCurrent
            groupId={group.id}
            updatedAt={updatedAt.toISOString()}
          />
          <RememberGroup
            id={group.id}
            name={group.name}
            // The log is newest first, so its first entry is the last change.
            updatedAt={activity.value.activities[0]?.createdAt.toISOString()}
          />
          <HomeCards>
            {gettingStarted ? (
              <GetStartedCard members={members.value} />
            ) : (
              <>
                <YouCard
                  groupId={group.id}
                  nets={balance.value.members}
                  expenses={expenses.value}
                  settlements={settlements.value}
                  transfers={balance.value.transfers}
                />
                <WhoPaysWhomCard
                  groupId={group.id}
                  currency={group.currency}
                  members={members.value}
                  view={balance.value}
                  settlements={settlements.value}
                />
              </>
            )}
          </HomeCards>
          <GroupTabs
            // Get started has its own Add expense.
            canAdd={!gettingStarted}
            tabs={[
              {
                id: "expenses",
                label: "Expenses",
                count: expenses.value.length,
                icon: <BillIcon />,
                panel: (
                  <>
                    <ScreenHeading title="Expenses" action={<RepeatButton />} />
                    <ExpensesSection
                      groupId={group.id}
                      currency={group.currency}
                      members={members.value}
                      expenses={expenses.value}
                      deleted={{ expenses: deleted.value, now }}
                    />
                  </>
                ),
              },
              {
                id: "members",
                label: "Members",
                count: members.value.length,
                icon: <UsersIcon />,
                panel: (
                  <>
                    <ScreenHeading
                      title="Members"
                      note={`${members.value.length} ${members.value.length === 1 ? "person" : "people"} in this group`}
                    />
                    <MembersSection
                      groupId={group.id}
                      members={members.value}
                      // Every net is 0 before the first expense or payment: no
                      // "settled up" noise under each name then.
                      nets={gettingStarted ? undefined : balance.value.members}
                      expenses={expenses.value}
                      settlements={settlements.value}
                      transfers={balance.value.transfers}
                    />
                  </>
                ),
              },
              {
                id: "payments",
                label: "Payments",
                icon: <PaymentsIcon />,
                panel: (
                  <>
                    <ScreenHeading title="Payments" />
                    <PaymentsSection
                      groupId={group.id}
                      members={members.value}
                      settlements={settlements.value}
                      now={now}
                    />
                  </>
                ),
              },
              {
                id: "activity",
                label: "Activity",
                icon: <ClockIcon />,
                panel: (
                  <>
                    <ScreenHeading title="Activity" />
                    <ActivitySection
                      groupId={group.id}
                      latest={activity.value}
                      currency={group.currency}
                      now={now}
                    />
                  </>
                ),
              },
            ]}
          />
        </div>
      </GroupScreens>
    </AddExpenseForm>
  );
}
