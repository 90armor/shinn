import { describe, expect, it } from "vitest";
import {
  addDays,
  formatCalendarDate,
  formatRelativeTime,
  isTimeZone,
  subtractYears,
  todayInTimeZone,
  toLocalIsoDate,
} from "./time";

const NOW = new Date("2026-11-30T10:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatRelativeTime", () => {
  it.each([
    ["the same instant", 0, "just now"],
    ["59 seconds", 59 * SECOND, "just now"],
    ["60 seconds", MINUTE, "1 min ago"],
    ["59 minutes", 59 * MINUTE + 59 * SECOND, "59 min ago"],
    ["60 minutes", HOUR, "1 h ago"],
    ["23 hours", 23 * HOUR + 59 * MINUTE, "23 h ago"],
    ["24 hours", DAY, "1 day ago"],
    ["6 days", 6 * DAY + 23 * HOUR, "6 days ago"],
  ])("%s ago -> %j", (_, ms, expected) => {
    expect(formatRelativeTime(ago(ms), NOW)).toBe(expected);
  });

  it("shows the UTC date from 7 days on", () => {
    expect(formatRelativeTime(ago(7 * DAY), NOW)).toBe("23 Nov 2026");
    expect(formatRelativeTime(new Date("2025-01-05T23:30:00.000Z"), NOW)).toBe(
      "5 Jan 2025",
    );
  });

  it("treats a time in the future (clock skew) as just now", () => {
    expect(formatRelativeTime(new Date(NOW.getTime() + HOUR), NOW)).toBe(
      "just now",
    );
  });
});

describe("formatCalendarDate", () => {
  it.each([
    ["2026-12-11", "11 Dec 2026"],
    ["2026-01-05", "5 Jan 2026"],
    ["2024-02-29", "29 Feb 2024"],
    ["1999-10-31", "31 Oct 1999"],
  ])("%s -> %s (same form as formatRelativeTime's date)", (date, text) => {
    expect(formatCalendarDate(date)).toBe(text);
  });

  it("does not shift the day by a time zone (no Date involved)", () => {
    // new Date("2026-03-01") is UTC midnight: read in UTC-x it is 28 Feb.
    expect(formatCalendarDate("2026-03-01")).toBe("1 Mar 2026");
  });
});

describe("toLocalIsoDate", () => {
  it("uses the local calendar day, zero-padded", () => {
    // Built from local parts, so the expected day holds in every time zone.
    expect(toLocalIsoDate(new Date(2026, 2, 5, 0, 30))).toBe("2026-03-05");
    expect(toLocalIsoDate(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });
});

describe("isTimeZone", () => {
  it.each([
    ["Asia/Phnom_Penh"],
    ["Asia/Yangon"],
    // Chromium reports Yangon by this older ICU name (measured in E2E).
    ["Asia/Rangoon"],
    ["UTC"],
    ["America/New_York"],
  ])("accepts %j", (name) => {
    expect(isTimeZone(name)).toBe(true);
  });

  it.each([[""], ["Mars/Olympus"], ["not a zone"], ["Asia/Yangon "]])(
    "rejects %j",
    (name) => {
      expect(isTimeZone(name)).toBe(false);
    },
  );
});

describe("todayInTimeZone", () => {
  // 20:00 UTC on 4 March: already 5 March in Yangon (+6:30) and Phnom Penh (+7).
  const NIGHT = new Date("2026-03-04T20:00:00Z");

  it.each([
    ["UTC", "2026-03-04"],
    ["Asia/Yangon", "2026-03-05"],
    ["Asia/Phnom_Penh", "2026-03-05"],
    ["America/New_York", "2026-03-04"],
  ])("%s -> %s", (timeZone, day) => {
    expect(todayInTimeZone(NIGHT, timeZone)).toBe(day);
  });

  it("turns over at local midnight (Yangon is +6:30)", () => {
    expect(
      todayInTimeZone(new Date("2026-03-04T17:29:59Z"), "Asia/Yangon"),
    ).toBe("2026-03-04");
    expect(
      todayInTimeZone(new Date("2026-03-04T17:30:00Z"), "Asia/Yangon"),
    ).toBe("2026-03-05");
  });

  it("zero-pads month and day", () => {
    expect(todayInTimeZone(new Date("2026-01-05T00:00:00Z"), "UTC")).toBe(
      "2026-01-05",
    );
  });
});

describe("subtractYears", () => {
  it.each([
    ["2026-12-11", 1, "2025-12-11"],
    ["2026-01-01", 1, "2025-01-01"],
    ["2026-03-05", 2, "2024-03-05"],
    // 29 Feb has no match in a common year: the last day of February.
    ["2028-02-29", 1, "2027-02-28"],
    ["2028-02-29", 4, "2024-02-29"],
  ])("%s - %i year(s) -> %s", (date, years, result) => {
    expect(subtractYears(date, years)).toBe(result);
  });
});

describe("addDays", () => {
  it.each([
    ["2026-12-11", 1, "2026-12-12"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2026-01-01", -1, "2025-12-31"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2027-02-28", 1, "2027-03-01"],
    ["2026-03-01", 0, "2026-03-01"],
  ])("%s + %i day(s) -> %s", (date, days, result) => {
    expect(addDays(date, days)).toBe(result);
  });
});
