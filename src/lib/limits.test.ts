import { describe, expect, it } from "vitest";
import { CURRENCY_CODES } from "./currency";
import { AMOUNT_MAX_MINOR_UNITS, amountMaxMinorUnits } from "./limits";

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
