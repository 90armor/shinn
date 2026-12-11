const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * "just now", "5 min ago", "3 h ago", "2 days ago", then from 7 days on a
 * date ("23 Nov 2026"). Relative times don't depend on a time zone, which
 * matters because the server renders this and runs in UTC. The date form uses
 * the UTC date, so it can be a day off near midnight for the viewer; it only
 * shows for entries a week old or more. No Intl: output is the same on every
 * server. A `then` after `now` (clock skew) is "just now".
 */
export function formatRelativeTime(then: Date, now: Date): string {
  const elapsed = now.getTime() - then.getTime();
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  if (elapsed < WEEK) {
    const days = Math.floor(elapsed / DAY);
    return days === 1 ? "1 day ago" : `${days} days ago`;
  }
  return `${then.getUTCDate()} ${MONTHS[then.getUTCMonth()]} ${then.getUTCFullYear()}`;
}

/**
 * A calendar date "YYYY-MM-DD" (an expense's date) -> "11 Dec 2026", the same
 * form as formatRelativeTime's date. Read from the string itself, never
 * through Date: new Date("2026-03-01") is UTC midnight, which is 28 Feb in a
 * time zone behind UTC. Expects a valid date (checked when it was saved).
 */
export function formatCalendarDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}

/**
 * The local calendar day of `date` as "YYYY-MM-DD", from the runtime's time
 * zone. For the browser's "today" (the Add expense default); on the server it
 * would be the UTC day.
 */
export function toLocalIsoDate(date: Date): string {
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

/**
 * An IANA time zone name this runtime knows ("Asia/Phnom_Penh", "UTC"). For
 * the zone a browser sends with an expense; an unknown name throws in Intl.
 */
export function isTimeZone(name: string): boolean {
  if (name.trim() !== name || name === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/**
 * The calendar day of `now` in `timeZone` as "YYYY-MM-DD": the user's
 * "today" for the expense date range. Uses Intl (unlike the formatters above)
 * because a time zone's offset and DST rules live there; it only computes a
 * date and never shows text. Expects a valid zone (isTimeZone); throws
 * otherwise.
 */
export function todayInTimeZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: "year" | "month" | "day") =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
}

/**
 * The same calendar day `years` earlier, as "YYYY-MM-DD"; 29 Feb becomes
 * 28 Feb in a common year. Read from the string, never through Date.
 */
export function subtractYears(date: string, years: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const year = y - years;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const day = m === 2 && d === 29 && !leap ? 28 : d;
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(year, 4)}-${pad(m, 2)}-${pad(day, 2)}`;
}

/**
 * The calendar day `days` after `date` (negative: before), as "YYYY-MM-DD".
 * Computed on UTC midnight, so no time zone or DST shifts the day.
 */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
