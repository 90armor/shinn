import type { CurrencyCode } from "@/lib/currency";
import { formatRelativeTime } from "@/lib/time";
import { describeActivity } from "./activityView";
import { ACTIVITY_LIST_LIMIT, type Activity } from "./service";

export const NO_ACTIVITY_TEXT = "No activity yet.";
export const ACTIVITY_LIMIT_TEXT = `Showing the latest ${ACTIVITY_LIST_LIMIT} changes.`;

export type ActivitySectionProps = {
  activities: readonly Activity[];
  currency: CurrencyCode;
  /** Request time, from the page (after connection()), so this stays pure. */
  now: Date;
};

/**
 * The activity log: what changed and when, newest first (no "who": there is
 * no login). Times are relative, so they don't depend on the server's time
 * zone; the exact UTC instant is on <time> for machines and on hover.
 */
export function ActivitySection({
  activities,
  currency,
  now,
}: ActivitySectionProps) {
  return (
    <section aria-labelledby="activity-heading" className="flex flex-col gap-4">
      <h2 id="activity-heading" className="text-lg font-semibold">
        Activity
      </h2>
      {activities.length === 0 ? (
        <p className="text-muted">{NO_ACTIVITY_TEXT}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border">
            {activities.map((activity) => {
              const instant = activity.createdAt.toISOString();
              return (
                <li
                  key={activity.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1"
                >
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
                </li>
              );
            })}
          </ul>
          {activities.length >= ACTIVITY_LIST_LIMIT && (
            <p className="text-sm text-muted">{ACTIVITY_LIMIT_TEXT}</p>
          )}
        </>
      )}
    </section>
  );
}
