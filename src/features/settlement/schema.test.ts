import { describe, expect, it } from "vitest";
import type { CurrencyCode } from "@/lib/currency";
import { AMOUNT_MAX_MINOR_UNITS } from "@/lib/limits";
import { parseWith } from "@/lib/validation";
import {
  addSettlementGroupSchema,
  addSettlementSchema,
  deleteSettlementSchema,
} from "./schema";

const GROUP = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
const FROM = "8d1e2f3a-4b5c-4d6e-9f70-a1b2c3d4e5f6";
const TO = "b7c8d9e0-f1a2-4b3c-8d4e-5f6a7b8c9d0e";

const valid = {
  groupId: GROUP,
  fromId: FROM,
  toId: TO,
  amount: "33.34",
  lastPaymentId: "",
};

function parse(
  overrides: Record<string, unknown> = {},
  currency: CurrencyCode = "USD",
) {
  return parseWith(addSettlementSchema(currency), {
    ...valid,
    ...overrides,
  });
}

function fieldErrors(overrides: Record<string, unknown>) {
  const result = parse(overrides);
  expect(result.ok).toBe(false);
  return result.ok ? {} : (result.error.fields ?? {});
}

describe("addSettlementGroupSchema", () => {
  it("accepts a UUID v4 groupId and drops other keys", () => {
    expect(parseWith(addSettlementGroupSchema, valid)).toEqual({
      ok: true,
      value: { groupId: GROUP },
    });
  });

  it.each([[""], ["not-an-id"], [undefined]])(
    "rejects groupId %j",
    (groupId) => {
      const result = parseWith(addSettlementGroupSchema, { groupId });
      expect(!result.ok && result.error.fields).toEqual({
        groupId: "Invalid ID",
      });
    },
  );
});

describe("addSettlementSchema", () => {
  it("parses a valid settlement: amount to minor units in the group currency", () => {
    expect(parse()).toEqual({
      ok: true,
      value: {
        groupId: GROUP,
        fromId: FROM,
        toId: TO,
        amount: { amount: 3334n, currency: "USD" },
        lastPaymentId: "",
      },
    });
    // MMK is whole units: the form's hidden amount is "631192", not "631192.00".
    const mmk = parse({ amount: "631192" }, "MMK");
    expect(mmk.ok && mmk.value.amount).toEqual({
      amount: 631192n,
      currency: "MMK",
    });
    const decimals = parse({ amount: "33.34" }, "MMK");
    expect(!decimals.ok && decimals.error.fields).toEqual({
      amount: "Enter a whole number, no decimals",
    });
  });

  it("drops unknown keys", () => {
    const result = parse({ extra: "x", createdAt: "2020-01-01" });
    expect(result.ok && Object.keys(result.value).sort()).toEqual([
      "amount",
      "fromId",
      "groupId",
      "lastPaymentId",
      "toId",
    ]);
  });

  describe("amount", () => {
    it.each([
      ["631192.00", 63119200n], // the plain decimal the form will send
      ["631,192.00", 63119200n],
      ["0.01", 1n],
      ["9,999,999,999.99", AMOUNT_MAX_MINOR_UNITS],
    ])("accepts %j", (amount, minor) => {
      const result = parse({ amount });
      expect(result.ok && result.value.amount.amount).toBe(minor);
    });

    it.each([
      ["", "Amount is required"],
      ["0", "Amount must be more than 0"],
      ["0.00", "Amount must be more than 0"],
      ["-5", "Amount cannot be negative"],
      ["1.234", "At most 2 decimal places"],
      ["abc", "Enter a valid amount, e.g. 1,234.50"],
      ["10,000,000,000.00", "Amount must be at most 9,999,999,999.99"],
    ])("rejects %j", (amount, message) => {
      expect(fieldErrors({ amount })).toEqual({ amount: message });
    });

    it("rejects a non-string amount", () => {
      expect(fieldErrors({ amount: 3334 })).toEqual({
        amount: "Amount must be text",
      });
    });
  });

  describe("members", () => {
    it("rejects a member paying themselves when one id is uppercase (ids are lowercased first)", () => {
      expect(fieldErrors({ toId: FROM.toUpperCase() })).toEqual({
        toId: "A member can't pay themselves",
      });
    });

    it("rejects a member paying themselves, on toId", () => {
      expect(fieldErrors({ toId: FROM })).toEqual({
        toId: "A member can't pay themselves",
      });
    });

    it.each([[""], ["not-an-id"], [undefined]])(
      "rejects fromId %j: a part payment with nobody picked sends none",
      (fromId) => {
        expect(fieldErrors({ fromId })).toEqual({ fromId: "Choose who paid" });
      },
    );

    it.each([
      ["toId", ""],
      ["toId", "6ba7b810-9dad-11d1-80b4-00c04fd430c8"], // UUID v1
      ["toId", 42],
    ])("rejects %s %j as Invalid ID", (field, value) => {
      expect(fieldErrors({ [field]: value })).toEqual({
        [field]: "Invalid ID",
      });
    });
  });

  describe("lineAmount (a part payment's limit)", () => {
    it.each([
      ["33.34", "33.34"], // all of it
      ["33.33", "33.34"],
      ["0.01", "33.34"],
      ["33.34", ""], // Mark as paid: no limit
      // A line adds up expenses, so it can be above one payment's cap.
      ["33.34", "20,000,000,000.00"],
    ])("accepts %j of %j", (amount, lineAmount) => {
      const result = parse({ amount, lineAmount });
      expect(result.ok && result.value.amount).toEqual(
        expect.objectContaining({ currency: "USD" }),
      );
    });

    it("rejects more than the line, on the amount, saying how much it can be", () => {
      expect(fieldErrors({ amount: "33.35", lineAmount: "33.34" })).toEqual({
        amount: "Enter 33.34 USD or less",
      });
      const mmk = parse({ amount: "300000", lineAmount: "55167" }, "MMK");
      expect(!mmk.ok && mmk.error.fields).toEqual({
        amount: "Enter 55,167 MMK or less",
      });
    });

    it("an amount that can't be read gets its own error, not the limit's", () => {
      expect(fieldErrors({ amount: "", lineAmount: "33.34" })).toEqual({
        amount: "Amount is required",
      });
    });

    it.each([["abc"], ["-1"], [42], [null]])(
      "rejects an unreadable line amount %j",
      (lineAmount) => {
        expect(fieldErrors({ lineAmount })).toEqual({
          lineAmount: "Invalid amount",
        });
      },
    );
  });

  describe("lastPaymentId", () => {
    const PAYMENT = "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f";

    it.each([
      ["", ""], // no payment between the two on the page
      [PAYMENT, PAYMENT],
      [PAYMENT.toUpperCase(), PAYMENT],
    ])("accepts %j", (lastPaymentId, expected) => {
      const result = parse({ lastPaymentId });
      expect(result.ok && result.value.lastPaymentId).toBe(expected);
    });

    it.each([["not-an-id"], [" "], [undefined], [42]])(
      "rejects %j as Invalid ID",
      (lastPaymentId) => {
        expect(fieldErrors({ lastPaymentId })).toEqual({
          lastPaymentId: "Invalid ID",
        });
      },
    );
  });

  it("returns every field error at once", () => {
    expect(
      Object.keys(fieldErrors({ fromId: "", toId: "x", amount: "0" })).sort(),
    ).toEqual(["amount", "fromId", "toId"]);
  });
});

describe("deleteSettlementSchema", () => {
  const PAYMENT = "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f";

  it("accepts the group and payment ids and drops other keys", () => {
    expect(
      parseWith(deleteSettlementSchema, {
        groupId: GROUP,
        settlementId: PAYMENT,
        amount: "1",
      }),
    ).toEqual({ ok: true, value: { groupId: GROUP, settlementId: PAYMENT } });
  });

  it.each([
    [{ groupId: GROUP, settlementId: "x" }, { settlementId: "Invalid ID" }],
    [{ groupId: "x", settlementId: PAYMENT }, { groupId: "Invalid ID" }],
    [{}, { groupId: "Invalid ID", settlementId: "Invalid ID" }],
  ])("rejects %j", (input, fields) => {
    const result = parseWith(deleteSettlementSchema, input);
    expect(!result.ok && result.error.fields).toEqual(fields);
  });
});
