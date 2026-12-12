import { describe, expect, it } from "vitest";
import { CURRENCY_CODES } from "./currency";
import {
  AMOUNT_MAX_MINOR_UNITS,
  amountMaxMinorUnits,
  PARTICIPANTS_MAX,
  SHARES_MAX,
  SPLIT_ROWS_MAX,
} from "./limits";

describe("amountMaxMinorUnits", () => {
  it("allows 10 integer digits in every currency", () => {
    // MMK/KHR 9,999,999,999; USD 9,999,999,999.99.
    expect(amountMaxMinorUnits("MMK")).toBe(9_999_999_999n);
    expect(amountMaxMinorUnits("KHR")).toBe(9_999_999_999n);
    expect(amountMaxMinorUnits("USD")).toBe(999_999_999_999n);
  });

  it("AMOUNT_MAX_MINOR_UNITS is the largest cap of any currency (the int64 overflow bound)", () => {
    const caps = CURRENCY_CODES.map(amountMaxMinorUnits);
    expect(caps.reduce((a, b) => (a > b ? a : b))).toBe(AMOUNT_MAX_MINOR_UNITS);
  });
});

describe("split limits", () => {
  it("a share is at most 100", () => {
    expect(SHARES_MAX).toBe(100);
  });

  it("a split form may list far more members than can share one expense", () => {
    // Groups of more than PARTICIPANTS_MAX members must still save an exact
    // or shares expense: only filled rows count toward PARTICIPANTS_MAX.
    expect(SPLIT_ROWS_MAX).toBe(1000);
    expect(SPLIT_ROWS_MAX).toBeGreaterThan(PARTICIPANTS_MAX);
  });
});
