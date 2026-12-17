"use client";

import { formatDateHeading } from "@/lib/calendar";
import { useLocalToday } from "./browserClock";

/**
 * One Expenses list date heading: "Today · Thu 17 Dec", "Yesterday · …",
 * "Mon 14 Dec", or with the year for another year. Today is the browser's
 * day; the server render (UTC, no today) shows the short date, and the
 * browser renders again with "Today" / "Yesterday".
 */
export function DateHeading({ date }: { date: string }) {
  const today = useLocalToday();
  return (
    <h3 className="text-sm font-semibold text-muted">
      <time dateTime={date}>{formatDateHeading(date, today)}</time>
    </h3>
  );
}
