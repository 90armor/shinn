import { describe, expect, it } from "vitest";
import {
  addMonths,
  clampDate,
  isPickable,
  formatLongDate,
  formatDateHeading,
  formatDay,
  formatShortDate,
  formatMonthYear,
  monthGrid,
  monthStart,
  moveFocus,
  weekday,
} from "./calendar";

describe("weekday", () => {
  it.each([
    ["2026-03-01", 0], // Sunday
    ["2026-03-05", 4], // Thursday
    ["2026-03-07", 6], // Saturday
    ["2024-02-29", 4],
  ])("%s -> %i (0 = Sunday), with no time zone involved", (date, day) => {
    expect(weekday(date)).toBe(day);
  });
});

describe("monthStart", () => {
  it("is the first day of the date's month", () => {
    expect(monthStart("2026-03-17")).toBe("2026-03-01");
    expect(monthStart("2026-12-01")).toBe("2026-12-01");
  });
});

describe("addMonths", () => {
  it.each([
    ["2026-03-05", 1, "2026-04-05"],
    ["2026-12-15", 1, "2027-01-15"],
    ["2026-01-15", -1, "2025-12-15"],
    // A day the target month lacks becomes its last day.
    ["2026-01-31", 1, "2026-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2026-03-31", -1, "2026-02-28"],
    ["2026-05-31", 1, "2026-06-30"],
    ["2026-03-05", 12, "2027-03-05"],
    ["2028-02-29", -12, "2027-02-28"],
  ])("%s + %i month(s) -> %s", (date, months, result) => {
    expect(addMonths(date, months)).toBe(result);
  });
});

describe("monthGrid", () => {
  it("lays a month out in Sunday-first weeks, padded with null", () => {
    // March 2026 starts on a Sunday and has 31 days: 5 weeks.
    const grid = monthGrid("2026-03-17");
    expect(grid).toHaveLength(5);
    expect(grid[0]).toEqual([
      "2026-03-01",
      "2026-03-02",
      "2026-03-03",
      "2026-03-04",
      "2026-03-05",
      "2026-03-06",
      "2026-03-07",
    ]);
    expect(grid[4]).toEqual([
      "2026-03-29",
      "2026-03-30",
      "2026-03-31",
      null,
      null,
      null,
      null,
    ]);
  });

  it("pads the first week before the 1st", () => {
    // 1 Dec 2026 is a Tuesday.
    expect(monthGrid("2026-12-01")[0]).toEqual([
      null,
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
  });

  it("has every day of the month once, and 7 cells per week", () => {
    for (const month of ["2026-02-01", "2028-02-01", "2026-08-01"]) {
      const grid = monthGrid(month);
      for (const week of grid) expect(week).toHaveLength(7);
      const days = grid.flat().filter((day) => day !== null);
      const expected =
        month === "2028-02-01" ? 29 : month === "2026-02-01" ? 28 : 31;
      expect(days).toHaveLength(expected);
      expect(new Set(days).size).toBe(expected);
    }
  });

  it("fits a month across six weeks (31 days starting on a Saturday)", () => {
    // 1 Aug 2026 is a Saturday.
    expect(monthGrid("2026-08-01")).toHaveLength(6);
  });
});

describe("clampDate", () => {
  it("keeps a date inside the bounds and moves one outside to the nearest bound", () => {
    expect(clampDate("2026-03-05", "2026-01-01", "2026-12-31")).toBe(
      "2026-03-05",
    );
    expect(clampDate("2025-12-31", "2026-01-01", "2026-12-31")).toBe(
      "2026-01-01",
    );
    expect(clampDate("2027-01-01", "2026-01-01", "2026-12-31")).toBe(
      "2026-12-31",
    );
  });

  it("treats a missing bound as open", () => {
    expect(clampDate("1999-01-01", undefined, "2026-12-31")).toBe("1999-01-01");
    expect(clampDate("2099-01-01", "2026-01-01")).toBe("2099-01-01");
  });
});

describe("isPickable", () => {
  const min = "2025-12-11";
  const max = "2026-12-11";

  it("allows the days from min to max, ends included", () => {
    expect(isPickable(min, "", min, max)).toBe(true);
    expect(isPickable("2026-06-01", "", min, max)).toBe(true);
    expect(isPickable(max, "", min, max)).toBe(true);
  });

  it("refuses a day before min or after max", () => {
    expect(isPickable("2025-12-10", "", min, max)).toBe(false);
    expect(isPickable("2026-12-12", "", min, max)).toBe(false);
  });

  it("allows the field's own value even outside the range (an old saved date)", () => {
    expect(isPickable("2024-01-05", "2024-01-05", min, max)).toBe(true);
    expect(isPickable("2024-01-06", "2024-01-05", min, max)).toBe(false);
  });

  it("treats a missing bound as open", () => {
    expect(isPickable("1999-01-01", "", undefined, max)).toBe(true);
    expect(isPickable("2099-01-01", "", min)).toBe(true);
  });
});

// The keys of the WAI-ARIA date picker grid. 5 Mar 2026 is a Thursday.
describe("moveFocus", () => {
  it.each([
    ["ArrowLeft", false, "2026-03-04"],
    ["ArrowRight", false, "2026-03-06"],
    ["ArrowUp", false, "2026-02-26"],
    ["ArrowDown", false, "2026-03-12"],
    ["Home", false, "2026-03-01"], // Sunday of that week
    ["End", false, "2026-03-07"], // Saturday of that week
    ["PageUp", false, "2026-02-05"],
    ["PageDown", false, "2026-04-05"],
    ["PageUp", true, "2025-03-05"],
    ["PageDown", true, "2027-03-05"],
  ])("%s (shift %s) from 2026-03-05 -> %s", (key, shift, result) => {
    expect(moveFocus("2026-03-05", key, shift)).toBe(result);
  });

  it("crosses month and year boundaries", () => {
    expect(moveFocus("2026-02-28", "ArrowDown", false)).toBe("2026-03-07");
    expect(moveFocus("2026-12-31", "ArrowRight", false)).toBe("2027-01-01");
    expect(moveFocus("2026-03-31", "PageDown", false)).toBe("2026-04-30");
  });

  it("returns null for a key it does not handle", () => {
    expect(moveFocus("2026-03-05", "Enter", false)).toBeNull();
    expect(moveFocus("2026-03-05", "a", false)).toBeNull();
  });
});

describe("formatMonthYear / formatLongDate", () => {
  it("names the month in full, for the calendar heading", () => {
    expect(formatMonthYear("2026-03-17")).toBe("March 2026");
    expect(formatMonthYear("2026-12-01")).toBe("December 2026");
  });

  it("names a day in full, for a day button's accessible name", () => {
    expect(formatLongDate("2026-03-05")).toBe("Thursday, 5 March 2026");
    expect(formatLongDate("2026-11-01")).toBe("Sunday, 1 November 2026");
  });
});

describe("formatShortDate", () => {
  it.each([
    ["2026-12-15", "Tue 15 Dec"],
    ["2026-03-01", "Sun 1 Mar"],
    ["2024-02-29", "Thu 29 Feb"],
  ])("%s -> %s (weekday, day, month; no year)", (date, text) => {
    expect(formatShortDate(date)).toBe(text);
  });
});

describe("formatDay", () => {
  it("adds the year only for another year than today's", () => {
    expect(formatDay("2026-12-14", "2026-12-23")).toBe("Mon 14 Dec");
    expect(formatDay("2025-12-15", "2026-12-23")).toBe("Mon 15 Dec 2025");
    expect(formatDay("2025-12-15", "")).toBe("Mon 15 Dec");
  });
});

describe("formatDateHeading", () => {
  const TODAY = "2026-12-17"; // a Thursday

  it("names today and yesterday before the short date", () => {
    expect(formatDateHeading("2026-12-17", TODAY)).toBe("Today · Thu 17 Dec");
    expect(formatDateHeading("2026-12-16", TODAY)).toBe(
      "Yesterday · Wed 16 Dec",
    );
  });

  it("shows other days of this year as the short date", () => {
    expect(formatDateHeading("2026-12-14", TODAY)).toBe("Mon 14 Dec");
    expect(formatDateHeading("2026-01-01", TODAY)).toBe("Thu 1 Jan");
  });

  it("adds the year for a day in another year, yesterday across New Year too", () => {
    expect(formatDateHeading("2025-12-15", TODAY)).toBe("Mon 15 Dec 2025");
    expect(formatDateHeading("2025-12-31", "2026-01-01")).toBe(
      "Yesterday · Wed 31 Dec",
    );
  });

  it("with no today yet (server render): only the short date", () => {
    expect(formatDateHeading("2026-12-17", "")).toBe("Thu 17 Dec");
    expect(formatDateHeading("2025-12-15", "")).toBe("Mon 15 Dec");
  });
});
