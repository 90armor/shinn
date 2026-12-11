import { describe, expect, it } from "vitest";
import {
  AMOUNT_MAX_MINOR_UNITS,
  DESCRIPTION_MAX_LENGTH,
  PARTICIPANTS_MAX,
} from "@/lib/limits";
import { parseWith } from "@/lib/validation";
import {
  addExpenseGroupSchema,
  addExpenseSchema,
  deleteExpenseSchema,
  updateExpenseSchema,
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
