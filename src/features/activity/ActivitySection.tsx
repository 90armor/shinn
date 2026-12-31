"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { DayGroups } from "@/components/DayGroups";
import type { CurrencyCode } from "@/lib/currency";
import { formatRelativeTime } from "@/lib/time";
import { olderActivityAction } from "./actions";
import {
  describeActivity,
  describeChanges,
  mergeActivity,
  type ChangeLine,
} from "./activityView";
import type { ActivityPage } from "./service";

export const NO_ACTIVITY_TEXT = "No activity yet.";
export const OLDER_ACTIVITY_ERROR =
  "Couldn’t load older changes. Try again. If it keeps failing, reload the page.";

export type ActivitySectionProps = {
  groupId: string;
  /** The group's newest entries. */
  latest: ActivityPage;
  currency: CurrencyCode;
  /** Request time, from the page (after connection()): no clock is read here. */
  now: Date;
};

/** An edit's changed parts: the label, the old value muted, the new in ink. */
function Changes({ lines }: { lines: readonly ChangeLine[] }) {
  return (
    // A long name wraps in its own column and leaves the values their room.
    <dl className="col-span-2 grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-3 pt-0.5 pb-1 text-sm">
      {lines.map(({ label, from, to }) => (
        <div key={label} className="contents">
          <dt className="min-w-0 break-words text-muted">{label}</dt>
          <dd className="min-w-0 break-words">
            {from !== null && <span className="text-muted">{from} → </span>}
            {to}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The activity log: what changed and when, newest first under day headings
 * (DayGroups, as the Expenses list; no "who": a
 * change is not tied to an account). Times are relative, so they don't depend on the server's time
 * zone; the exact UTC instant is on <time> for machines and on hover.
 * Show older adds the next page below, and a page refresh keeps it
 * (mergeActivity).
 */
export function ActivitySection({
  groupId,
  latest,
  currency,
  now,
}: ActivitySectionProps) {
  const [loaded, setLoaded] = useState<{
    page: ActivityPage;
    /** The entries the last press added: the first one's id, and how many. */
    firstId: string | undefined;
    count: number;
  } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  const firstAdded = useRef<HTMLSpanElement>(null);
  const lastPageLoaded = useRef(false);
  const { activities, hasOlder } = mergeActivity(latest, loaded?.page ?? null);

  // The last page takes the button away, and the focus with it: go on from
  // the first entry it added (in the button's place, so no scrolling), unless
  // the user has moved on. Once per press: effects run again when Next shows
  // a left page.
  useEffect(() => {
    if (!lastPageLoaded.current) return;
    lastPageLoaded.current = false;
    if (document.activeElement === document.body) {
      firstAdded.current?.focus({ preventScroll: true });
    }
  }, [loaded]);

  async function showOlder() {
    const last = activities.at(-1);
    if (status === "loading" || !last) return;
    setStatus("loading");
    // A failed request (offline, or a deploy since) throws.
    const older = await olderActivityAction(groupId, last.id).catch(() => null);
    setStatus(older ? "idle" : "failed");
    if (!older) return;
    lastPageLoaded.current = !older.hasOlder;
    setLoaded({
      page: {
        activities: [...activities, ...older.activities],
        hasOlder: older.hasOlder,
      },
      firstId: older.activities[0]?.id,
      count: older.activities.length,
    });
  }

  return (
    // No heading: the group page's Activity tab names this panel.
    <div className="flex flex-col gap-4">
      {activities.length === 0 ? (
        <p className="text-muted">{NO_ACTIVITY_TEXT}</p>
      ) : (
        // A grid row: the time keeps its own right column on the first
        // line, and a long line wraps under itself, not under the time.
        <DayGroups
          itemClassName="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-1"
          items={activities.map((activity) => {
            const instant = activity.createdAt.toISOString();
            const lines = describeChanges(activity.entry, currency);
            const isFirstAdded = activity.id === loaded?.firstId;
            return {
              key: activity.id,
              instant,
              content: (
                <>
                  <span
                    ref={isFirstAdded ? firstAdded : undefined}
                    tabIndex={isFirstAdded ? -1 : undefined}
                    className="min-w-0 break-words focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    {describeActivity(activity.entry, currency)}
                  </span>
                  <time
                    dateTime={instant}
                    title={instant}
                    className="text-sm whitespace-nowrap text-muted"
                  >
                    {formatRelativeTime(activity.createdAt, now)}
                  </time>
                  {lines.length > 0 && <Changes lines={lines} />}
                </>
              ),
            };
          })}
        />
      )}
      {status === "failed" && (
        <p role="alert" className="text-sm text-danger">
          Error: {OLDER_ACTIVITY_ERROR}
        </p>
      )}
      {hasOlder && (
        // aria-disabled, not disabled: that would drop the keyboard's focus.
        <Button
          variant="ghost"
          className="w-full aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          aria-disabled={status === "loading" || undefined}
          onClick={showOlder}
        >
          {status === "loading" ? "Loading…" : "Show older"}
        </Button>
      )}
      {/* Empty while loading, so the same count again is a new text to read. */}
      <p role="status" className="sr-only">
        {loaded &&
          status === "idle" &&
          activities.some(({ id }) => id === loaded.firstId) &&
          `${loaded.count} older ${loaded.count === 1 ? "change" : "changes"} shown`}
      </p>
    </div>
  );
}
