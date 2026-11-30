import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "./time";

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
