import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { Card } from "@/components/Card";
import { ActivitySection } from "@/features/activity/ActivitySection";
import { listActivity } from "@/features/activity/service";
import { BalanceSection } from "@/features/balance/BalanceSection";
import { toBalanceView } from "@/features/balance/balanceView";
import { ExpensesSection } from "@/features/expense/ExpensesSection";
import { listExpenses } from "@/features/expense/service";
import { EditGroupForm } from "@/features/group/EditGroupForm";
import { GetStartedCard } from "@/features/group/GetStartedCard";
import {
  groupSummaryLine,
  showGetStarted,
} from "@/features/group/groupSummary";
import { groupTitle } from "@/features/group/groupTitle";
import { RememberGroup } from "@/features/group/RememberGroup";
import { getGroup } from "@/features/group/service";
import { ShareGroup } from "@/features/group/ShareGroup";
import { MembersSection } from "@/features/member/MembersSection";
import { listMembers } from "@/features/member/service";
import { PaymentsSection } from "@/features/settlement/PaymentsSection";
import { listSettlements } from "@/features/settlement/service";
import { getDb } from "@/server/db";

// generateMetadata and the page share one getGroup per request (one query,
// and one "[group] getGroup failed" log line on a DB error), via React cache
// (generate-metadata.md: React cache memoizes across generateMetadata and Pages).
const loadGroup = cache((id: string) => getGroup(getDb(), id));

// The tab title is the group name. Reads params + the DB, so under Cache
// Components it runs at request time and streams in with the page
// (generate-metadata.md › With Cache Components). noindex comes from
// src/app/groups/layout.tsx.
export async function generateMetadata({
  params,
}: PageProps<"/groups/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: groupTitle(await loadGroup(id)) };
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
    <main className="flex flex-1 items-start justify-center px-4 py-16">
      <Suspense
        fallback={
          <Card className="w-full max-w-2xl">
            <p className="text-muted">Loading group…</p>
          </Card>
        }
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
  const result = await loadGroup(id);

  if (!result.ok) {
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
  // Random values and timestamps). Passed down so ActivitySection stays pure.
  await connection();
  const now = new Date();

  // Order: Get started or Balance (the answer), Expenses (the list), Payments,
  // then Members; ExpensesSection's empty text says "below" (keep in sync).
  // Get started stands in for Balance while there are no expenses and no
  // payments; the first expense's refresh() brings the Balance back.
  return (
    <Card className="flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <h1 className="min-w-0 text-2xl font-semibold break-words">
            {group.name}
          </h1>
          <EditGroupForm groupId={group.id} name={group.name} />
        </div>
        <p className="text-sm text-muted">
          {groupSummaryLine(group.currency, members.value.length)}
        </p>
        <ShareGroup groupId={group.id} justCreated={justCreated} />
        <RememberGroup id={group.id} name={group.name} />
      </div>
      {showGetStarted({
        expenses: expenses.value,
        settlements: settlements.value,
      }) ? (
        <GetStartedCard
          groupId={group.id}
          currency={group.currency}
          members={members.value}
        />
      ) : (
        <BalanceSection groupId={group.id} view={balance.value} />
      )}
      <ExpensesSection
        groupId={group.id}
        currency={group.currency}
        members={members.value}
        expenses={expenses.value}
      />
      <PaymentsSection
        groupId={group.id}
        members={members.value}
        settlements={settlements.value}
        now={now}
      />
      <MembersSection groupId={group.id} members={members.value} />
      <ActivitySection
        activities={activity.value}
        currency={group.currency}
        now={now}
      />
    </Card>
  );
}
