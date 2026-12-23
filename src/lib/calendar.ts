/**
 * Calendar-date helpers for the DatePicker: every date is a "YYYY-MM-DD"
 * string (an expense's date, no time zone). Day arithmetic goes through UTC
 * midnight (`Date.UTC`), so no time zone or DST can shift a day. Weeks start
 * on Sunday. Expects valid dates.
 */
import { addDays } from "./time";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

function toIso(year: number, month: number, day: number): string {
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 0 (Sunday) to 6 (Saturday). */
export function weekday(date: string): number {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The first day of the date's month. */
export function monthStart(date: string): string {
  const [y, m] = parts(date);
  return toIso(y, m, 1);
}

/**
 * The same day `months` later (negative: earlier). A day the target month
 * lacks becomes its last day: 31 Jan + 1 month = 28 (or 29) Feb.
 */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = parts(date);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return toIso(year, month, Math.min(d, daysInMonth(year, month)));
}

/** The date's month as Sunday-first weeks of 7 cells; null pads before the 1st and after the last day. */
export function monthGrid(date: string): (string | null)[][] {
  const [y, m] = parts(date);
  const first = toIso(y, m, 1);
  const cells: (string | null)[] = Array.from(
    { length: weekday(first) },
    () => null,
  );
  for (let day = 1; day <= daysInMonth(y, m); day++) {
    cells.push(toIso(y, m, day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** The date, or the nearest bound when it is outside them; a missing bound is open. */
export function clampDate(date: string, min?: string, max?: string): string {
  if (min !== undefined && date < min) return min;
  if (max !== undefined && date > max) return max;
  return date;
}

/**
 * Whether the calendar lets the user pick `day`: inside min..max, or the
 * field's current value (an old saved date the user keeps, which the server
 * accepts unchanged).
 */
export function isPickable(
  day: string,
  value: string,
  min?: string,
  max?: string,
): boolean {
  return day === value || clampDate(day, min, max) === day;
}

/**
 * Where a key moves the focused day in the calendar grid (WAI-ARIA date
 * picker): arrows a day or a week, Home/End the week's Sunday/Saturday,
 * PageUp/PageDown a month (with Shift, a year). null: not a grid key. The
 * caller clamps the result to the allowed range.
 */
export function moveFocus(
  date: string,
  key: string,
  shiftKey: boolean,
): string | null {
  switch (key) {
    case "ArrowLeft":
      return addDays(date, -1);
    case "ArrowRight":
      return addDays(date, 1);
    case "ArrowUp":
      return addDays(date, -7);
    case "ArrowDown":
      return addDays(date, 7);
    case "Home":
      return addDays(date, -weekday(date));
    case "End":
      return addDays(date, 6 - weekday(date));
    case "PageUp":
      return addMonths(date, shiftKey ? -12 : -1);
    case "PageDown":
      return addMonths(date, shiftKey ? 12 : 1);
    default:
      return null;
  }
}

/** "March 2026": the calendar's heading. */
export function formatMonthYear(date: string): string {
  const [y, m] = parts(date);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** "Thursday, 5 March 2026": a day button's accessible name. */
export function formatLongDate(date: string): string {
  const [y, m, d] = parts(date);
  return `${WEEKDAY_NAMES[weekday(date)]}, ${d} ${MONTH_NAMES[m - 1]} ${y}`;
}

/** "Tue 15 Dec": a Share summary's date line (no year, as in a chat). */
export function formatShortDate(date: string): string {
  const [, m, d] = parts(date);
  return `${WEEKDAY_NAMES[weekday(date)].slice(0, 3)} ${d} ${MONTH_NAMES[m - 1].slice(0, 3)}`;
}

/**
 * "Mon 14 Dec", with the year when it is not today's year ("Mon 15 Dec 2025").
 * `today` as in formatDateHeading: "" when not known yet gives no year.
 */
export function formatDay(date: string, today: string): string {
  const short = formatShortDate(date);
  return today === "" || date.slice(0, 4) === today.slice(0, 4)
    ? short
    : `${short} ${Number(date.slice(0, 4))}`;
}

/**
 * A date heading in the Expenses list: "Today · Thu 17 Dec", "Yesterday ·
 * Wed 16 Dec", else "Mon 14 Dec", with the year when it is not today's year
 * ("Mon 15 Dec 2025"). `today` is the viewer's day ("YYYY-MM-DD"); "" when
 * not known yet (the server render): then only the short date, no year.
 */
export function formatDateHeading(date: string, today: string): string {
  const day = formatDay(date, today);
  if (today === "") return day;
  if (date === today) return `Today · ${day}`;
  if (date === addDays(today, -1))
    return `Yesterday · ${formatShortDate(date)}`;
  return day;
}
