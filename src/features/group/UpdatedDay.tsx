import { formatUpdatedAt } from "./recentGroups";

/**
 * At the right end of a group's row on the home page: when it last changed,
 * "2:05 PM" today, else "Thu 17 Dec". Nothing when the time is not known yet.
 * The clock is read at render; the list only renders in the browser (its
 * server snapshot is empty), so there is no mismatch.
 */
export function UpdatedDay({ updatedAt }: { updatedAt?: string }) {
  if (updatedAt === undefined) return null;
  return (
    <time
      dateTime={updatedAt}
      className="shrink-0 text-xs font-normal whitespace-nowrap text-muted"
    >
      {formatUpdatedAt(updatedAt, new Date())}
    </time>
  );
}
