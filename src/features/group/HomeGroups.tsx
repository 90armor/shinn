"use client";

import Link from "next/link";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { buttonClassName, type ButtonStyle } from "@/components/Button";
import {
  CoinIcon,
  InfoIcon,
  LinkIcon,
  LockIcon,
  PlusIcon,
} from "@/components/Icons";
import { AboutLink } from "@/features/about/AboutLink";
import { SignIn } from "@/features/account/SignIn";
import type { AccountStatus } from "@/features/account/accountStatus";
import { useAccount, useArrivingAccount } from "@/features/account/useAccount";
import { CURRENCY_CODES } from "@/lib/currency";
import { cx } from "@/lib/cx";
import { initials } from "@/lib/initials";
import { groupsOverviewAction } from "./actions";
import {
  overviewPill,
  type GroupOverview,
  type OverviewPill,
} from "./groupOverview";
import { GroupsFoldButton } from "./GroupsFoldButton";
import { HomeSwap } from "./HomeSwap";
import {
  byLastUpdated,
  deviceStorage,
  loadInBatches,
  parseRecentGroups,
  readRecentGroupsRaw,
  shownGroups,
  subscribeRecentGroups,
  type RecentGroup,
} from "./recentGroups";
import { UpdatedDay } from "./UpdatedDay";

/** The list changed in another tab or this one; module-level, so the reference is stable. */
const subscribe = (onChange: () => void) =>
  subscribeRecentGroups(window, onChange);

/** undefined: the server left the group out (deleted, or a failed load). */
type Overview = Readonly<Record<string, GroupOverview | undefined>>;

/**
 * The home page: this device's groups (localStorage), or the first-visit
 * welcome when there are none. The server snapshot is `undefined`, unlike the
 * browser's `null` for "nothing stored", so the server and hydration renders
 * show neither (the user accepted a blank main area until JS runs). Each
 * shown row's overview (summary line, status) comes from the server after.
 */
export function HomeGroups() {
  const raw = useSyncExternalStore(
    subscribe,
    () => readRecentGroupsRaw(deviceStorage),
    () => undefined,
  );
  const groups = useMemo(
    () => (raw === undefined ? null : byLastUpdated(parseRecentGroups(raw))),
    [raw],
  );
  const account = useAccount();
  const arriving = useArrivingAccount();
  const [expanded, setExpanded] = useState(false);
  const overview = useGroupsOverview(groups && shownGroups(groups, expanded));
  return (
    <HomeGroupsView
      groups={groups}
      account={account}
      arriving={arriving}
      overview={overview}
      expanded={expanded}
      onExpandedChange={setExpanded}
    />
  );
}

/**
 * Asks the server for the groups' overviews: when the set of ids changes
 * (not when only a date does), and when the tab is shown again. A page left
 * and revealed again (cacheComponents' <Activity>) re-runs the effect, so it
 * asks again. Asked in batches, top rows first (loadInBatches); each answer is
 * added to what is there. An answer older than the latest load is dropped.
 */
function useGroupsOverview(groups: readonly RecentGroup[] | null): Overview {
  const [overview, setOverview] = useState<Overview>({});
  const idsKey = groups
    ? groups
        .map((g) => g.id)
        .sort()
        .join(",")
    : "";
  // In display order; not a dependency, so a new order alone asks nothing.
  const shownIds = useEffectEvent(() => (groups ?? []).map((g) => g.id));

  useEffect(() => {
    if (idsKey === "") return;
    let latest = 0;
    let active = true;
    const load = () => {
      const visible = () => document.visibilityState === "visible";
      if (!visible()) return;
      const request = ++latest;
      void loadInBatches(
        shownIds(),
        groupsOverviewAction,
        (answer) => setOverview((shown) => ({ ...shown, ...answer })),
        () => active && request === latest && visible(),
      );
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", load);
    };
  }, [idsKey]);

  return overview;
}

/**
 * null: storage not read yet (nothing); []: first visit, or just signed in on
 * a new device and the account's groups are on their way; else the list.
 */
export function HomeGroupsView({
  groups,
  arriving = false,
  ...list
}: {
  groups: readonly RecentGroup[] | null;
  arriving?: boolean;
} & Omit<GroupsListProps, "groups">) {
  if (groups === null) return null;
  if (groups.length === 0) {
    return arriving ? (
      <p role="status" className="my-auto text-muted">
        Getting your groups…
      </p>
    ) : (
      <FirstVisit account={list.account} />
    );
  }
  return <GroupsList groups={groups} {...list} />;
}

type GroupsListProps = {
  /** Missing: not known yet, shown as where signing in is off. */
  account?: AccountStatus;
  groups: readonly RecentGroup[];
  overview: Overview;
  /** All groups show, not only the first ones (shownGroups). */
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
};

function GroupsList({
  account,
  groups,
  overview,
  expanded,
  onExpandedChange,
}: GroupsListProps) {
  const count = groups.length;
  const foldable = shownGroups(groups, false).length < count;
  return (
    <section
      aria-labelledby="home-groups-heading"
      // Room below md for the floating New group button.
      className="flex w-full max-w-2xl flex-col gap-4 pb-24 md:pb-0"
    >
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1
            id="home-groups-heading"
            className="text-2xl font-semibold tracking-tight max-md:text-4xl max-md:font-bold"
          >
            Your groups
          </h1>
          <p className="text-sm text-muted">
            {count} {count === 1 ? "group" : "groups"}{" "}
            {account?.account ? "in your account" : "on this device"}
          </p>
        </div>
        {/* From md; below md it floats at the bottom. A wrapper, because cx
            does not merge Tailwind classes (hidden vs the button's inline-flex). */}
        <div className="hidden shrink-0 md:block">
          <NewGroupLink />
        </div>
      </div>
      <ul
        id="home-groups-list"
        className="overflow-hidden rounded-card border border-border bg-surface shadow-card"
      >
        {shownGroups(groups, expanded).map((group) => (
          <li key={group.id} className="border-border not-first:border-t">
            <GroupRow group={group} overview={overview[group.id]} />
          </li>
        ))}
      </ul>
      {foldable && (
        <GroupsFoldButton
          listId="home-groups-list"
          count={count}
          expanded={expanded}
          onExpandedChange={onExpandedChange}
          fullWidth
        />
      )}
      {/* The sidebar has the offer or the note, and the About link, from md. */}
      {!account?.enabled && (
        <p className="flex gap-2 text-sm text-muted md:hidden">
          <InfoIcon />
          <span>
            This list is only in this browser and can be cleared. Keep each
            group&apos;s link in your chat.
          </span>
        </p>
      )}
      {account?.enabled && !account.account && <SignIn kind="home" />}
      <div className="flex md:hidden">
        <AboutLink />
      </div>
      <div
        data-bottom-bar=""
        className="fixed right-[max(1rem,var(--edge-right))] bottom-(--bottom-gap) z-10 rounded-full shadow-float md:hidden"
      >
        <NewGroupLink size="lg" className="min-h-14" />
      </div>
    </section>
  );
}

function NewGroupLink({ size, className }: ButtonStyle) {
  return (
    <Link href="/groups/new" className={buttonClassName({ size, className })}>
      <PlusIcon />
      New group
    </Link>
  );
}

function GroupRow({
  group,
  overview,
}: {
  group: RecentGroup;
  overview: GroupOverview | undefined;
}) {
  // A grid: the tile, the name over the summary, the date at the right. The
  // status pill sits under the date from sm; on a phone it goes under the
  // summary, so the name keeps its width (at 320px it broke inside words).
  return (
    <Link
      href={`/groups/${group.id}`}
      // The name stops at 2 lines; the whole name on hover.
      title={group.name}
      // The ring sits inside the row: the list clips what is outside it, so
      // the first and last row have its corners.
      className="group [li:first-child>&]:rounded-t-card [li:last-child>&]:rounded-b-card grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 max-md:py-4 hover:bg-field focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
    >
      <span
        aria-hidden="true"
        className={cx(
          "grid size-10 place-items-center self-center rounded-md bg-field text-sm font-semibold text-primary group-hover:bg-surface max-md:size-11 max-md:rounded-full",
          // Beside the name, summary and pill (phones) or name and summary.
          overview && "row-span-3 sm:row-span-2",
        )}
      >
        {initials(group.name)}
      </span>
      {/* self-baseline on the name and the day: the day sits on the name's
          first line, not in the middle of two. leading-7: the clamp cuts off
          what sticks out of a line, and Burmese needs more than 24px. */}
      <span className="col-start-2 line-clamp-2 min-w-0 self-baseline leading-7 font-semibold break-words max-md:text-[1.0625rem]">
        {group.name}
      </span>
      <span className="col-start-3 row-start-1 self-baseline justify-self-end">
        <UpdatedDay updatedAt={group.updatedAt} />
      </span>
      {overview && (
        <>
          <span className="col-span-2 col-start-2 text-sm text-muted sm:col-span-1">
            {overview.summary}
          </span>
          <span className="col-start-2 justify-self-start sm:col-start-3 sm:row-start-2 sm:justify-self-end">
            <StatusPill {...overviewPill(overview, group.me)} />
          </span>
        </>
      )}
    </Link>
  );
}

const PILL_TONE: Record<OverviewPill["status"], string> = {
  settle: "bg-owe-subtle text-owe",
  settled: "bg-owed-subtle text-owed",
  // On the hovered row (field) the pill turns surface, so its shape stays.
  empty: "bg-field text-muted group-hover:bg-surface",
};

/**
 * Words in every state, so colour is never the only signal. On a phone it
 * wraps: "You get back" with the largest amounts is wider than the row at 320px.
 */
function StatusPill({ status, label }: OverviewPill) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium sm:whitespace-nowrap",
        PILL_TONE[status],
      )}
    >
      {status !== "empty" && (
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-current"
        />
      )}
      {label}
    </span>
  );
}

/**
 * No groups on this device: what Shinn does, Create a group, and an example
 * group that swaps with the three steps (HomeSwap). Phones: in that order,
 * then About. From md two columns: the words, button and About on the left,
 * the swap on the right.
 */
function FirstVisit({ account }: { account?: AccountStatus }) {
  return (
    <div className="my-auto grid w-full max-w-4xl gap-x-12 gap-y-6 md:grid-cols-2 md:gap-y-4">
      <div className="flex flex-col gap-3 md:self-end">
        <p className="text-sm font-medium text-primary">
          Shared expenses, sorted
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
          Split group costs and see who pays whom
        </h1>
        <p className="text-muted">
          For trips, house bills and the office coffee run. Add what everyone
          paid; Shinn tells each person what to send.
        </p>
        <Link
          href="/groups/new"
          className={buttonClassName({
            size: "lg",
            className: "mt-3 w-full md:w-auto md:self-start",
          })}
        >
          Create a group
        </Link>
        {account?.enabled && !account.account && <SignIn kind="first" />}
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <LockIcon />
            No login needed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <LinkIcon />
            Share the link to invite
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CoinIcon />
            {CURRENCY_CODES.join(", ")}
          </span>
        </p>
      </div>
      <div className="min-w-0 md:col-start-2 md:row-span-2 md:row-start-1 md:self-center">
        <HomeSwap />
      </div>
      <div className="flex md:self-start">
        <AboutLink />
      </div>
    </div>
  );
}
