"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { formatDateHeading } from "@/lib/calendar";
import { groupRuns } from "@/lib/runs";
import { toLocalIsoDate } from "@/lib/time";

export type DayGroupsProps = {
  /** Newest first. `instant` is an ISO time ("2026-12-21T09:00:00.000Z"). */
  items: readonly { key: string; instant: string; content: ReactNode }[];
  /** Classes for each row's <li>. */
  itemClassName?: string;
};

const noSubscribe = () => () => {};

/**
 * One day heading: "Today · Mon 21 Dec", "Yesterday · …", "Fri 18 Dec".
 * `today` "" (not known yet: the server render) gives the plain day. Shared
 * with the Expenses list (DateHeading), so both look the same.
 */
export function DayHeading({ day, today }: { day: string; today: string }) {
  return (
    <h3 className="text-sm font-semibold text-muted">
      <time dateTime={day}>{formatDateHeading(day, today)}</time>
    </h3>
  );
}

/**
 * A list of timed rows (payments, activity) under day headings, the same
 * headings as the Expenses list ("Today · Mon 21 Dec", "Yesterday · …",
 * "Fri 18 Dec"). The day is the browser's: the server runs in UTC, so its
 * render (and hydration) groups by the UTC day with plain headings, and the
 * browser renders again with its own days and "Today" / "Yesterday".
 */
export function DayGroups({ items, itemClassName }: DayGroupsProps) {
  const inBrowser = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const dayOf = (instant: string) =>
    inBrowser ? toLocalIsoDate(new Date(instant)) : instant.slice(0, 10);
  const today = inBrowser ? toLocalIsoDate(new Date()) : "";
  return (
    <div className="flex flex-col gap-4">
      {groupRuns(items, (item) => dayOf(item.instant)).map(
        ([day, dayItems]) => (
          <section key={day} className="flex flex-col gap-1">
            <DayHeading day={day} today={today} />
            <ul className="flex flex-col divide-y divide-border">
              {dayItems.map((item) => (
                <li key={item.key} className={itemClassName}>
                  {item.content}
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}
