import { DayGroups } from "@/components/DayGroups";
import type { CurrencyCode } from "@/lib/currency";
import { formatRelativeTime } from "@/lib/time";
import { ACTIVITY_LIST_LIMIT, describeActivity } from "./activityView";
import type { Activity } from "./service";

export const NO_ACTIVITY_TEXT = "No activity yet.";
export const ACTIVITY_LIMIT_TEXT = `Showing the latest ${ACTIVITY_LIST_LIMIT} changes.`;

export type ActivitySectionProps = {
  activities: readonly Activity[];
  currency: CurrencyCode;
  /** Request time, from the page (after connection()), so this stays pure. */
  now: Date;
};

/**
 * The activity log: what changed and when, newest first under day headings
 * (DayGroups, as the Expenses list; no "who": there is
 * no login). Times are relative, so they don't depend on the server's time
 * zone; the exact UTC instant is on <time> for machines and on hover.
 */
export function ActivitySection({
  activities,
  currency,
  now,
}: ActivitySectionProps) {
  return (
    // No heading: the group page's Activity tab names this panel.
    <div className="flex flex-col gap-4">
      {activities.length === 0 ? (
        <p className="text-muted">{NO_ACTIVITY_TEXT}</p>
      ) : (
        <>
          {/* A grid row: the time keeps its own right column on the first
              line, and a long line wraps under itself, not under the time. */}
          <DayGroups
            itemClassName="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-1"
            items={activities.map((activity) => {
              const instant = activity.createdAt.toISOString();
              return {
                key: activity.id,
                instant,
                content: (
                  <>
                    <span className="min-w-0 break-words">
                      {describeActivity(activity.entry, currency)}
                    </span>
                    <time
                      dateTime={instant}
                      title={instant}
                      className="text-sm whitespace-nowrap text-muted"
                    >
                      {formatRelativeTime(activity.createdAt, now)}
                    </time>
                  </>
                ),
              };
            })}
          />
          {activities.length >= ACTIVITY_LIST_LIMIT && (
            <p className="text-sm text-muted">{ACTIVITY_LIMIT_TEXT}</p>
          )}
        </>
      )}
    </div>
  );
}
