import { describe, expect, it } from "vitest";
import type { CurrencyCode } from "@/lib/currency";
import {
  AMOUNT_MAX_MINOR_UNITS,
  DESCRIPTION_MAX_LENGTH,
  PARTICIPANTS_MAX,
  SPLIT_NOTE_MAX_LENGTH,
  SPLIT_ROWS_MAX,
} from "@/lib/limits";
import { parseWith } from "@/lib/validation";
import {
  deletedExpenseDataSchema,
  addExpenseGroupSchema,
  addExpenseSchema,
  deleteExpenseSchema,
  updateExpenseSchema,
  updateExpenseTargetSchema,
} from "./schema";

const GROUP = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
const PAYER = "8d1e2f3a-4b5c-4d6e-9f70-a1b2c3d4e5f6";
const OTHER = "b7c8d9e0-f1a2-4b3c-8d4e-5f6a7b8c9d0e";

// The server's clock in these tests: 11:30 on 11 Dec 2026 in Yangon.
const NOW = new Date("2026-12-11T05:00:00Z");
const RANGE = { now: NOW };
const RANGE_MESSAGE = "Choose a date from 11 Dec 2025 to today";
// Only for input no form sends: a non-string or an over-long zone.
const TIME_ZONE_MESSAGE = "Invalid time zone";

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;
}

const valid = {
  groupId: GROUP,
  payerId: PAYER,
  amount: "1,234.50",
  description: "Dinner",
  date: "2026-12-11",
  timeZone: "Asia/Yangon",
  participantIds: [PAYER, OTHER],
};

function parse(overrides: Record<string, unknown> = {}) {
  return parseWith(addExpenseSchema("USD", RANGE), { ...valid, ...overrides });
}

function fieldErrors(overrides: Record<string, unknown>) {
  const result = parse(overrides);
  expect(result.ok).toBe(false);
  return result.ok ? {} : (result.error.fields ?? {});
}

describe("addExpenseGroupSchema", () => {
  it("accepts a UUID v4 groupId and drops other keys", () => {
    expect(parseWith(addExpenseGroupSchema, valid)).toEqual({
      ok: true,
      value: { groupId: GROUP },
    });
  });

  it.each([[""], ["not-an-id"], [undefined]])(
    "rejects groupId %j",
    (groupId) => {
      const result = parseWith(addExpenseGroupSchema, { groupId });
      expect(!result.ok && result.error.fields).toEqual({
        groupId: "Invalid ID",
      });
    },
  );

  it.each([GROUP, "", undefined])("accepts expenseId %j", (expenseId) => {
    expect(
      parseWith(addExpenseGroupSchema, { groupId: GROUP, expenseId }),
    ).toEqual({ ok: true, value: { groupId: GROUP, expenseId } });
  });

  it.each(["1", null, 5])("rejects expenseId %j", (expenseId) => {
    const result = parseWith(addExpenseGroupSchema, {
      groupId: GROUP,
      expenseId,
    });
    expect(!result.ok && result.error.fields).toEqual({
      expenseId: "Invalid ID",
    });
  });
});

describe("addExpenseSchema", () => {
  it("parses a valid expense: amount to minor units in the group currency", () => {
    expect(parse()).toEqual({
      ok: true,
      value: {
        groupId: GROUP,
        payerId: PAYER,
        amount: { amount: 123450n, currency: "USD" },
        description: "Dinner",
        date: "2026-12-11",
        timeZone: "Asia/Yangon",
        participantIds: [PAYER, OTHER],
        split: { mode: "equal", participantIds: [PAYER, OTHER] },
      },
    });
  });

  it("uses the currency it was built with", () => {
    const result = parseWith(addExpenseSchema("USD", RANGE), valid);
    expect(result.ok && result.value.amount.currency).toBe("USD");
  });

  it("allows a payer who is not a participant", () => {
    expect(parse({ participantIds: [OTHER] }).ok).toBe(true);
  });

  it("drops unknown keys", () => {
    const result = parse({ extra: "x" });
    expect(result.ok && "extra" in result.value).toBe(false);
  });

  describe("amount", () => {
    it.each([
      ["", "Amount is required"],
      ["0", "Amount must be more than 0"],
      ["0.00", "Amount must be more than 0"],
      ["-5", "Amount cannot be negative"],
      ["1.234", "At most 2 decimal places"],
      ["abc", "Enter a valid amount, e.g. 1,234.50"],
      ["10,000,000,000.00", "Amount must be at most 9,999,999,999.99"],
      ["92,233,720,368,547,758.07", "Amount must be at most 9,999,999,999.99"],
    ])("rejects %j", (amount, message) => {
      expect(fieldErrors({ amount })).toEqual({ amount: message });
    });

    it.each([
      ["0.01", 1n],
      ["9,999,999,999.99", AMOUNT_MAX_MINOR_UNITS],
      ["9999999999.99", AMOUNT_MAX_MINOR_UNITS],
    ])("accepts %j", (amount, minor) => {
      const result = parse({ amount });
      expect(result.ok && result.value.amount.amount).toBe(minor);
    });

    it("rejects a non-string amount", () => {
      expect(fieldErrors({ amount: 100 })).toEqual({
        amount: "Amount must be text",
      });
    });

    it("takes whole units in an MMK group, at most 9,999,999,999", () => {
      const mmk = (amount: string) =>
        parseWith(addExpenseSchema("MMK", RANGE), { ...valid, amount });
      const amountOf = (amount: string) => {
        const result = mmk(amount);
        return result.ok ? result.value.amount : result.error.fields;
      };
      expect(amountOf("1,500")).toEqual({ amount: 1500n, currency: "MMK" });
      expect(amountOf("9,999,999,999")).toEqual({
        amount: 9_999_999_999n,
        currency: "MMK",
      });
      expect(amountOf("1,234.50")).toEqual({
        amount: "Enter a whole number, no decimals",
      });
      expect(amountOf("10,000,000,000")).toEqual({
        amount: "Amount must be at most 9,999,999,999",
      });
    });
  });

  describe("payerId", () => {
    it("lowercases an uppercase payer id, like idSchema (ids are stored lowercase)", () => {
      const result = parse({ payerId: PAYER.toUpperCase() });
      expect(result.ok && result.value.payerId).toBe(PAYER);
    });

    it.each([[""], ["not-an-id"], [undefined]])("rejects %j", (payerId) => {
      expect(fieldErrors({ payerId })).toEqual({ payerId: "Choose who paid" });
    });
  });

  describe("participantIds", () => {
    it.each([
      [[], "Choose at least one person"],
      [undefined, "Choose at least one person"],
      ["not-an-array", "Choose at least one person"],
      [[PAYER, PAYER], "Each person can only be chosen once"],
      [[PAYER, "not-an-id"], "Invalid ID"],
      [[""], "Invalid ID"],
    ])("rejects %j", (participantIds, message) => {
      expect(fieldErrors({ participantIds })).toEqual({
        participantIds: message,
      });
    });

    it(`accepts ${PARTICIPANTS_MAX} distinct ids`, () => {
      const ids = Array.from({ length: PARTICIPANTS_MAX }, (_, i) => uuid(i));
      expect(parse({ participantIds: ids }).ok).toBe(true);
    });

    it(`rejects ${PARTICIPANTS_MAX + 1} ids`, () => {
      const ids = Array.from({ length: PARTICIPANTS_MAX + 1 }, (_, i) =>
        uuid(i),
      );
      expect(fieldErrors({ participantIds: ids })).toEqual({
        participantIds: `At most ${PARTICIPANTS_MAX} people per expense`,
      });
    });

    it("rejects a huge list with the size message", () => {
      const ids = Array.from({ length: 50_000 }, (_, i) => uuid(i));
      expect(fieldErrors({ participantIds: ids }).participantIds).toBe(
        `At most ${PARTICIPANTS_MAX} people per expense`,
      );
    });
  });

  describe("description", () => {
    it.each([[""], ["   "], [undefined]])("stores %j as null", (d) => {
      const result = parse({ description: d });
      expect(result.ok && result.value.description).toBeNull();
    });

    it("trims", () => {
      const result = parse({ description: "  Taxi  " });
      expect(result.ok && result.value.description).toBe("Taxi");
    });

    it("keeps Burmese text", () => {
      const result = parse({ description: "ညစာ" });
      expect(result.ok && result.value.description).toBe("ညစာ");
    });

    it(`accepts ${DESCRIPTION_MAX_LENGTH} characters and rejects one more`, () => {
      expect(
        parse({ description: "a".repeat(DESCRIPTION_MAX_LENGTH) }).ok,
      ).toBe(true);
      expect(
        fieldErrors({ description: "a".repeat(DESCRIPTION_MAX_LENGTH + 1) }),
      ).toEqual({
        description: `Description must be at most ${DESCRIPTION_MAX_LENGTH} characters`,
      });
    });

    it("rejects a non-string", () => {
      expect(fieldErrors({ description: 5 })).toEqual({
        description: "Description must be text",
      });
    });
  });

  describe("date", () => {
    it.each([["2026-12-11"], ["2026-02-28"], ["2025-12-11"]])(
      "accepts the calendar date %j as it is",
      (date) => {
        const result = parse({ date });
        expect(result.ok && result.value.date).toBe(date);
      },
    );

    it.each([
      [undefined],
      [""],
      ["   "],
      ["2026-02-30"],
      ["2025-02-29"],
      ["2026-13-01"],
      ["2026-1-5"],
      ["11/12/2026"],
      ["2026-12-11T00:00:00Z"],
      [" 2026-12-11"],
    ])("rejects %j", (date) => {
      expect(fieldErrors({ date })).toEqual({ date: "Choose a date" });
    });

    it("rejects a non-string", () => {
      expect(fieldErrors({ date: 20261211 })).toEqual({
        date: "Choose a date",
      });
    });

    // From the same day one year ago to today, both in the sent time zone.
    it.each([["2026-12-12"], ["2025-12-10"], ["2100-12-31"], ["1999-01-01"]])(
      "rejects %j: in the future or more than a year ago",
      (date) => {
        expect(fieldErrors({ date })).toEqual({ date: RANGE_MESSAGE });
      },
    );

    it("uses the browser's time zone for today, not the server's UTC day", () => {
      // 20:00 UTC on 4 March: 5 March in Yangon, still 4 March in UTC.
      const night = { now: new Date("2026-03-04T20:00:00Z") };
      const at = (timeZone: string) =>
        parseWith(addExpenseSchema("USD", night), {
          ...valid,
          date: "2026-03-05",
          timeZone,
        });
      expect(at("Asia/Yangon").ok).toBe(true);
      expect(at("Asia/Phnom_Penh").ok).toBe(true);
      const utc = at("UTC");
      expect(!utc.ok && utc.error.fields).toEqual({
        date: "Choose a date from 4 Mar 2025 to today",
      });
    });

    it("shows the range error together with other field errors", () => {
      expect(fieldErrors({ amount: "0", date: "2026-12-12" })).toEqual({
        amount: "Amount must be more than 0",
        date: RANGE_MESSAGE,
      });
    });
  });

  // The date range check reads value.date: it must not run on a value that
  // is not an object (a root issue), or parsing would throw, not fail.
  it.each([[null], [undefined], ["2026-12-11"], [[]]])(
    "returns VALIDATION for the non-object %j, without throwing",
    (input) => {
      const result = parseWith(addExpenseSchema("USD", RANGE), input);
      expect(!result.ok && result.error.code).toBe("VALIDATION");
    },
  );

  describe("timeZone", () => {
    it.each([[undefined], [7], ["A".repeat(65)]])(
      "rejects %j, without a date range error",
      (timeZone) => {
        // Not a zone name at all: the date is not checked.
        expect(fieldErrors({ timeZone, date: "2100-01-01" })).toEqual({
          timeZone: TIME_ZONE_MESSAGE,
        });
      },
    );

    // A zone the server does not know (blank before hydration, a name newer
    // than its tzdata, Chrome's "Etc/Unknown") never blocks a save: the date
    // is checked against the range that covers every zone instead. Every
    // zone's today is within a day of the UTC day (UTC-12 to UTC+14). NOW
    // is 11 Dec 2026 in UTC, so from 10 Dec 2025 to 12 Dec 2026.
    it.each([[""], ["Etc/Unknown"], ["Mars/Olympus"], [" Asia/Yangon"]])(
      "falls back to the widest range for the unknown zone %j",
      (timeZone) => {
        const at = (date: string) => parse({ timeZone, date });
        expect(at("2026-12-12").ok).toBe(true);
        expect(at("2025-12-10").ok).toBe(true);
        expect(at("2026-12-13")).toMatchObject({
          ok: false,
          error: {
            fields: { date: "Choose a date from 10 Dec 2025 to today" },
          },
        });
        expect(at("2025-12-09").ok).toBe(false);
      },
    );

    it("uses the sent zone's exact range when the zone is known", () => {
      // Same dates as the fallback above, in Yangon: both out of range.
      expect(fieldErrors({ date: "2026-12-12" })).toEqual({
        date: RANGE_MESSAGE,
      });
      expect(fieldErrors({ date: "2025-12-10" })).toEqual({
        date: RANGE_MESSAGE,
      });
    });
  });

  it("reports every bad field at once", () => {
    expect(
      Object.keys(
        fieldErrors({ payerId: "", amount: "", date: "", participantIds: [] }),
      ).sort(),
    ).toEqual(["amount", "date", "participantIds", "payerId"]);
  });
});

// ---------------------------------------------------------------------------
// Split modes. The form sends splitMode, the equal checkboxes
// (participantIds), and for exact/shares one hidden member id per member
// (splitMemberIds) with one exactAmounts and one shareCounts entry each, in
// the same order. The mode decides which lists are read.

const THIRD = "c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f";
const SPLIT_MESSAGES = {
  forged: "Invalid split",
  badId: "Invalid ID",
  tooManyRows: "Too many members in this form",
  tooManyPeople: `At most ${PARTICIPANTS_MAX} people per expense`,
  noAmount: "Enter an amount for at least one person",
  noShare: "Enter a share for at least one person",
  shareFormat: "Enter a whole number from 1 to 100",
  shareRange: "A share must be from 1 to 100",
  mode: "Choose how to split",
};

/** An MMK expense of 1,000 split by `mode` between PAYER, OTHER and THIRD. */
function parseSplit(
  overrides: Record<string, unknown>,
  currency: CurrencyCode = "MMK",
) {
  return parseWith(addExpenseSchema(currency, RANGE), {
    ...valid,
    amount: currency === "MMK" ? "1,000" : "1,000.00",
    participantIds: [],
    splitMemberIds: [PAYER, OTHER, THIRD],
    exactAmounts: ["", "", ""],
    shareCounts: ["", "", ""],
    ...overrides,
  });
}

function splitOf(result: ReturnType<typeof parseSplit>) {
  return result.ok ? result.value.split : result.error.fields;
}

function splitErrors(
  overrides: Record<string, unknown>,
  currency: CurrencyCode = "MMK",
) {
  const result = parseSplit(overrides, currency);
  expect(result.ok).toBe(false);
  return result.ok ? {} : (result.error.fields ?? {});
}

describe("split: exact amounts", () => {
  const exact = (rows: unknown[], extra: Record<string, unknown> = {}) =>
    parseSplit({ splitMode: "exact", exactAmounts: rows, ...extra });

  it("reads Burmese digits", () => {
    expect(splitOf(exact(["၆၀၀", "400", ""]))).toEqual({
      mode: "exact",
      parts: [
        { participantId: PAYER, value: 600n, note: null },
        { participantId: OTHER, value: 400n, note: null },
      ],
    });
  });

  it("600 / 400 of 1,000: an exact split, and the people sharing as participantIds", () => {
    const result = exact(["600", "400", ""]);
    expect(result.ok && result.value.split).toEqual({
      mode: "exact",
      parts: [
        { participantId: PAYER, value: 600n, note: null },
        { participantId: OTHER, value: 400n, note: null },
      ],
    });
    expect(result.ok && result.value.participantIds).toEqual([PAYER, OTHER]);
  });

  it("drops blank, whitespace-only and 0 rows (not sharing) and trims the rest", () => {
    expect(splitOf(exact([" 1,000 ", "0", "   "]))).toEqual({
      mode: "exact",
      parts: [{ participantId: PAYER, value: 1000n, note: null }],
    });
  });

  it("drops a USD row that reads as 0 (0.00)", () => {
    const result = parseSplit(
      { splitMode: "exact", exactAmounts: ["1,000", "0.00", ""] },
      "USD",
    );
    expect(splitOf(result)).toEqual({
      mode: "exact",
      parts: [{ participantId: PAYER, value: 100000n, note: null }],
    });
  });

  it.each([
    ["00", "Enter a valid amount, e.g. 1,234"],
    ["007", "Enter a valid amount, e.g. 1,234"],
    ["-5", "Amount cannot be negative"],
    ["1.5", "Enter a whole number, no decimals"],
    ["abc", "Enter a valid amount, e.g. 1,234"],
  ])("a row %j gets its own error under that row", (row, message) => {
    expect(
      splitErrors({ splitMode: "exact", exactAmounts: ["600", row, ""] }),
    ).toEqual({ "exactAmounts.1": message });
  });

  it("a non-string row is a forged list", () => {
    expect(
      splitErrors({ splitMode: "exact", exactAmounts: ["600", 400, ""] }),
    ).toEqual({ splitMemberIds: SPLIT_MESSAGES.forged });
  });

  it.each([
    [["600", "300", ""], "The amounts add up to 900 MMK, not 1,000 MMK"],
    [["600", "401", ""], "The amounts add up to 1,001 MMK, not 1,000 MMK"],
  ])(
    "amounts %j that do not add up to the total: the section error",
    (rows, message) => {
      expect(splitErrors({ splitMode: "exact", exactAmounts: rows })).toEqual({
        exactAmounts: message,
      });
    },
  );

  it("no row filled: the section error", () => {
    expect(
      splitErrors({ splitMode: "exact", exactAmounts: ["", "0", " "] }),
    ).toEqual({ exactAmounts: SPLIT_MESSAGES.noAmount });
  });

  it("shows row errors together with other field errors, and skips the add-up check", () => {
    expect(
      splitErrors({
        splitMode: "exact",
        amount: "",
        payerId: "",
        exactAmounts: ["abc", "1", ""],
      }),
    ).toEqual({
      amount: "Amount is required",
      payerId: "Choose who paid",
      "exactAmounts.0": "Enter a valid amount, e.g. 1,234",
    });
  });

  it("skips the add-up check when the amount is invalid", () => {
    expect(
      splitErrors({
        splitMode: "exact",
        amount: "abc",
        exactAmounts: ["1", "", ""],
      }),
    ).toEqual({ amount: "Enter a valid amount, e.g. 1,234" });
  });

  it.each([[undefined], [[]], [["not-an-id"]], ["junk"]])(
    "does not check participantIds %j at all",
    (participantIds) => {
      expect(exact(["1,000", "", ""], { participantIds }).ok).toBe(true);
    },
  );
});

describe("split: exact notes", () => {
  const exact = (rows: unknown[], notes: unknown) =>
    parseSplit({ splitMode: "exact", exactAmounts: rows, exactNotes: notes });
  const NOTE_TOO_LONG = `A note must be at most ${SPLIT_NOTE_MAX_LENGTH} characters`;
  const NOTE_WITHOUT_AMOUNT = "Enter an amount, or clear the note";

  it("keeps each person's note, trimmed; a blank one is null", () => {
    expect(splitOf(exact(["600", "400", ""], [" Latte ", "  ", ""]))).toEqual({
      mode: "exact",
      parts: [
        { participantId: PAYER, value: 600n, note: "Latte" },
        { participantId: OTHER, value: 400n, note: null },
      ],
    });
  });

  it(`allows a note of ${SPLIT_NOTE_MAX_LENGTH} characters, not one more`, () => {
    const max = "a".repeat(SPLIT_NOTE_MAX_LENGTH);
    expect(exact(["1,000", "", ""], [max, "", ""]).ok).toBe(true);
    expect(
      splitErrors({
        splitMode: "exact",
        exactAmounts: ["1,000", "", ""],
        exactNotes: [`${max}a`, "", ""],
      }),
    ).toEqual({ "exactNotes.0": NOTE_TOO_LONG });
  });

  it.each(["", " ", "0"])(
    "a note on a row whose amount is %j is an error on that amount",
    (row) => {
      expect(
        splitErrors({
          splitMode: "exact",
          exactAmounts: ["1,000", row, ""],
          exactNotes: ["", "Latte", ""],
        }),
      ).toEqual({ "exactAmounts.1": NOTE_WITHOUT_AMOUNT });
    },
  );

  it("missing notes (a direct caller) read as no notes", () => {
    expect(splitOf(exact(["1,000", "", ""], undefined))).toEqual({
      mode: "exact",
      parts: [{ participantId: PAYER, value: 1000n, note: null }],
    });
  });

  it.each([
    ["not a list", "Latte"],
    ["a shorter list", ["Latte"]],
    ["a non-string note", [1, "", ""]],
  ])("%s is a forged list", (_, notes) => {
    expect(
      splitErrors({
        splitMode: "exact",
        exactAmounts: ["1,000", "", ""],
        exactNotes: notes,
      }),
    ).toEqual({ splitMemberIds: SPLIT_MESSAGES.forged });
  });

  it("too many notes: the size bound, before any other check", () => {
    expect(
      splitErrors({
        splitMode: "exact",
        exactAmounts: ["1,000", "", ""],
        exactNotes: Array(SPLIT_ROWS_MAX + 1).fill(""),
      }),
    ).toEqual({ exactNotes: SPLIT_MESSAGES.tooManyRows });
  });

  it("ignores notes outside exact (shares keeps no note)", () => {
    expect(
      splitOf(
        parseSplit({
          splitMode: "shares",
          shareCounts: ["1", "", ""],
          exactNotes: ["Latte", "Tea", 3],
        }),
      ),
    ).toEqual({
      mode: "shares",
      parts: [{ participantId: PAYER, value: 1n }],
    });
  });
});

describe("split: shares", () => {
  const shares = (rows: unknown[], extra: Record<string, unknown> = {}) =>
    parseSplit({ splitMode: "shares", shareCounts: rows, ...extra });

  it("2 / 1 / 1: a shares split", () => {
    expect(splitOf(shares(["2", "1", "1"]))).toEqual({
      mode: "shares",
      parts: [
        { participantId: PAYER, value: 2n },
        { participantId: OTHER, value: 1n },
        { participantId: THIRD, value: 1n },
      ],
    });
  });

  it("reads Burmese digits, with the same range", () => {
    expect(splitOf(shares(["၂", "၁", ""]))).toEqual({
      mode: "shares",
      parts: [
        { participantId: PAYER, value: 2n },
        { participantId: OTHER, value: 1n },
      ],
    });
    expect(
      splitErrors({ splitMode: "shares", shareCounts: ["1", "၁၀၁", ""] }),
    ).toEqual({ "shareCounts.1": SPLIT_MESSAGES.shareRange });
  });

  it('accepts " 2 " as 2 and "007" as 7, the largest share 100, and drops "0" and "00"', () => {
    expect(splitOf(shares([" 2 ", "007", "0"]))).toEqual({
      mode: "shares",
      parts: [
        { participantId: PAYER, value: 2n },
        { participantId: OTHER, value: 7n },
      ],
    });
    expect(splitOf(shares(["100", "00", ""]))).toEqual({
      mode: "shares",
      parts: [{ participantId: PAYER, value: 100n }],
    });
  });

  it.each([["101"], ["999"]])("a share %j is out of range", (row) => {
    expect(
      splitErrors({ splitMode: "shares", shareCounts: ["1", row, ""] }),
    ).toEqual({ "shareCounts.1": SPLIT_MESSAGES.shareRange });
  });

  it.each([["+2"], ["2e1"], ["-1"], ["1.5"], ["abc"], ["1000"], ["1,0"]])(
    "a share %j is not a whole number from 1 to 100",
    (row) => {
      expect(
        splitErrors({ splitMode: "shares", shareCounts: ["1", row, ""] }),
      ).toEqual({ "shareCounts.1": SPLIT_MESSAGES.shareFormat });
    },
  );

  it("no share: the section error", () => {
    expect(
      splitErrors({ splitMode: "shares", shareCounts: ["", "0", "00"] }),
    ).toEqual({ shareCounts: SPLIT_MESSAGES.noShare });
  });

  it.each([[undefined], [[]]])(
    "does not check participantIds %j at all",
    (participantIds) => {
      expect(shares(["1", "", ""], { participantIds }).ok).toBe(true);
    },
  );
});

describe("split: size bounds", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => uuid(i));

  it(`${PARTICIPANTS_MAX + 1} members with ${PARTICIPANTS_MAX} filled: accepted (only filled rows count)`, () => {
    const result = parseSplit({
      splitMode: "shares",
      splitMemberIds: ids(PARTICIPANTS_MAX + 1),
      shareCounts: [...Array(PARTICIPANTS_MAX).fill("1"), ""],
    });
    expect(result.ok && result.value.participantIds).toHaveLength(
      PARTICIPANTS_MAX,
    );
  });

  it(`${PARTICIPANTS_MAX + 1} filled: the section error`, () => {
    expect(
      splitErrors({
        splitMode: "shares",
        splitMemberIds: ids(PARTICIPANTS_MAX + 1),
        shareCounts: Array(PARTICIPANTS_MAX + 1).fill("1"),
      }),
    ).toEqual({ shareCounts: SPLIT_MESSAGES.tooManyPeople });
  });

  it(`${PARTICIPANTS_MAX + 1} exact amounts filled: the section error`, () => {
    expect(
      splitErrors({
        splitMode: "exact",
        splitMemberIds: ids(PARTICIPANTS_MAX + 1),
        exactAmounts: [...Array(PARTICIPANTS_MAX).fill("9"), "100"],
      }),
    ).toEqual({ exactAmounts: SPLIT_MESSAGES.tooManyPeople });
  });

  it(`a group of ${SPLIT_ROWS_MAX} members can save`, () => {
    expect(
      parseSplit({
        splitMode: "shares",
        splitMemberIds: ids(SPLIT_ROWS_MAX),
        shareCounts: ["1", ...Array(SPLIT_ROWS_MAX - 1).fill("")],
      }).ok,
    ).toBe(true);
  });

  it(`more than ${SPLIT_ROWS_MAX} rows: the bound errors only, no per-row work`, () => {
    expect(
      splitErrors({
        splitMode: "shares",
        splitMemberIds: ids(SPLIT_ROWS_MAX + 1),
        shareCounts: Array(SPLIT_ROWS_MAX + 1).fill("abc"),
      }),
    ).toEqual({
      splitMemberIds: SPLIT_MESSAGES.tooManyRows,
      shareCounts: SPLIT_MESSAGES.tooManyRows,
    });
  });

  it("a huge value list is bounded before its rows are read", () => {
    expect(
      splitErrors({
        splitMode: "exact",
        exactAmounts: Array(50_000).fill("abc"),
      }),
    ).toEqual({ exactAmounts: SPLIT_MESSAGES.tooManyRows });
  });
});

describe("split: forged lists", () => {
  it.each([
    ["lists of different lengths", { exactAmounts: ["1,000", ""] }],
    ["member ids that are not a list", { splitMemberIds: undefined }],
    ["amounts that are not a list", { exactAmounts: "1,000" }],
    ["a repeated member id", { splitMemberIds: [PAYER, OTHER, PAYER] }],
    ["a non-string member id", { splitMemberIds: [PAYER, OTHER, 3] }],
  ])("%s: an error on splitMemberIds", (_, overrides) => {
    expect(
      splitErrors({
        splitMode: "exact",
        exactAmounts: ["1,000", "", ""],
        ...overrides,
      }),
    ).toEqual({ splitMemberIds: SPLIT_MESSAGES.forged });
  });

  it("a malformed member id: Invalid ID on splitMemberIds", () => {
    expect(
      splitErrors({
        splitMode: "exact",
        splitMemberIds: [PAYER, "not-an-id", THIRD],
        exactAmounts: ["1,000", "", ""],
      }),
    ).toEqual({ splitMemberIds: SPLIT_MESSAGES.badId });
  });

  it("lowercases member ids, like idSchema", () => {
    expect(
      splitOf(
        parseSplit({
          splitMode: "exact",
          splitMemberIds: [PAYER.toUpperCase(), OTHER, THIRD],
          exactAmounts: ["1,000", "", ""],
        }),
      ),
    ).toEqual({
      mode: "exact",
      parts: [{ participantId: PAYER, value: 1000n, note: null }],
    });
  });
});

describe("split: the mode", () => {
  it("a missing mode is equal (callers that predate the split)", () => {
    expect(splitOf(parse())).toEqual({
      mode: "equal",
      participantIds: [PAYER, OTHER],
    });
  });

  it.each([["percent"], [""], [1]])(
    "an unknown mode %j: the mode error",
    (splitMode) => {
      expect(fieldErrors({ splitMode })).toEqual({
        splitMode: SPLIT_MESSAGES.mode,
      });
    },
  );

  it("equal ignores the exact and shares lists, junk included, and drops them", () => {
    const result = parse({
      splitMode: "equal",
      splitMemberIds: ["junk", 3],
      exactAmounts: "junk",
      shareCounts: Array(50_000).fill("abc"),
    });
    expect(result.ok && result.value.split).toEqual({
      mode: "equal",
      participantIds: [PAYER, OTHER],
    });
    expect(
      result.ok &&
        ["splitMode", "splitMemberIds", "exactAmounts", "shareCounts"].some(
          (key) => key in result.value,
        ),
    ).toBe(false);
  });

  it("equal still checks participantIds with its own messages", () => {
    expect(fieldErrors({ splitMode: "equal", participantIds: [] })).toEqual({
      participantIds: "Choose at least one person",
    });
  });

  it("updateExpenseSchema reads the split the same way", () => {
    const result = parseWith(updateExpenseSchema("MMK", RANGE), {
      ...valid,
      expenseId: "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f",
      amount: "10",
      splitMode: "shares",
      splitMemberIds: [PAYER, OTHER],
      shareCounts: ["3", "2"],
    });
    expect(result.ok && result.value.split).toEqual({
      mode: "shares",
      parts: [
        { participantId: PAYER, value: 3n },
        { participantId: OTHER, value: 2n },
      ],
    });
  });
});

describe("updateExpenseTargetSchema", () => {
  const ids = { groupId: GROUP, expenseId: PAYER };

  it("reads the version as sent, and a missing or non-text one as blank", () => {
    const basedOn = (sent: object) => {
      const result = parseWith(updateExpenseTargetSchema, { ...ids, ...sent });
      return result.ok && result.value.basedOn;
    };
    expect(basedOn({ basedOn: " v " })).toBe(" v ");
    expect(basedOn({})).toBe("");
    expect(basedOn({ basedOn: 7 })).toBe("");
  });

  it("rejects a bad id", () => {
    expect(
      parseWith(updateExpenseTargetSchema, { ...ids, expenseId: "x" }).ok,
    ).toBe(false);
  });
});

describe("updateExpenseSchema", () => {
  const EXPENSE = "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f";

  it("parses the same fields as add, plus the expense id", () => {
    const result = parseWith(updateExpenseSchema("USD", RANGE), {
      ...valid,
      expenseId: EXPENSE,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        groupId: GROUP,
        expenseId: EXPENSE,
        payerId: PAYER,
        amount: { amount: 123450n, currency: "USD" },
        description: "Dinner",
        date: "2026-12-11",
        timeZone: "Asia/Yangon",
        participantIds: [PAYER, OTHER],
        split: { mode: "equal", participantIds: [PAYER, OTHER] },
      },
    });
  });

  it.each([[""], ["not-an-id"], [undefined], [uuid(1).replace("-4", "-1")]])(
    "rejects expenseId %j",
    (expenseId) => {
      const result = parseWith(updateExpenseSchema("USD", RANGE), {
        ...valid,
        expenseId,
      });
      expect(!result.ok && result.error.fields).toEqual({
        expenseId: "Invalid ID",
      });
    },
  );

  it("keeps the add rules (date in range)", () => {
    const result = parseWith(updateExpenseSchema("USD", RANGE), {
      ...valid,
      expenseId: EXPENSE,
      date: "2026-12-12",
    });
    expect(!result.ok && result.error.fields).toEqual({ date: RANGE_MESSAGE });
  });

  // An old expense can still be edited (e.g. its amount) without a new date.
  it("accepts the saved date unchanged, even when it is out of range", () => {
    const saved = { now: NOW, savedDate: "2020-01-01" };
    const edit = (date: string) =>
      parseWith(updateExpenseSchema("USD", saved), {
        ...valid,
        expenseId: EXPENSE,
        date,
      });
    expect(edit("2020-01-01").ok).toBe(true);
    expect(edit("2026-12-01").ok).toBe(true);
    const moved = edit("2020-01-02");
    expect(!moved.ok && moved.error.fields).toEqual({ date: RANGE_MESSAGE });
  });

  it("keeps the add rules (amount > 0)", () => {
    const result = parseWith(updateExpenseSchema("USD", RANGE), {
      ...valid,
      expenseId: EXPENSE,
      amount: "0",
    });
    expect(!result.ok && result.error.fields).toEqual({
      amount: "Amount must be more than 0",
    });
  });
});

describe("deleteExpenseSchema", () => {
  const EXPENSE = "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f";

  it("accepts the group and expense ids and drops other keys", () => {
    expect(
      parseWith(deleteExpenseSchema, {
        groupId: GROUP,
        expenseId: EXPENSE,
        amount: "1",
      }),
    ).toEqual({ ok: true, value: { groupId: GROUP, expenseId: EXPENSE } });
  });

  it.each([
    [{ groupId: GROUP, expenseId: "x" }, { expenseId: "Invalid ID" }],
    [{ groupId: "x", expenseId: EXPENSE }, { groupId: "Invalid ID" }],
    [{}, { groupId: "Invalid ID", expenseId: "Invalid ID" }],
  ])("rejects %j", (input, fields) => {
    const result = parseWith(deleteExpenseSchema, input);
    expect(!result.ok && result.error.fields).toEqual(fields);
  });
});

describe("deletedExpenseDataSchema (the copy of a deleted expense)", () => {
  const COPY = {
    description: "Lunch",
    amount: "9000",
    date: "2026-12-10",
    splitMode: "exact",
    createdAt: "2026-12-11T05:00:00.000Z",
    payer: { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" },
    participants: [
      {
        id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
        name: "Aung",
        value: "9000",
        note: "Rice",
      },
    ],
  };
  const valid = (copy: unknown) =>
    deletedExpenseDataSchema.safeParse(copy).success;

  it("accepts a copy, with null description, value and note", () => {
    expect(valid(COPY)).toBe(true);
    expect(
      valid({
        ...COPY,
        description: null,
        splitMode: "equal",
        participants: [{ ...COPY.participants[0], value: null, note: null }],
      }),
    ).toBe(true);
  });

  it.each([
    ["a decimal amount", { amount: "1.5" }],
    ["a negative amount", { amount: "-1" }],
    ["an unknown split mode", { splitMode: "percent" }],
    ["a bad createdAt", { createdAt: "yesterday" }],
    ["no participants", { participants: [] }],
    ["a bad payer id", { payer: { id: "x", name: "Aung" } }],
    [
      "a decimal value",
      { participants: [{ ...COPY.participants[0], value: "1.5" }] },
    ],
  ])("rejects %s", (_label, change) => {
    expect(valid({ ...COPY, ...change })).toBe(false);
  });
});
