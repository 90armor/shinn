import { describe, expect, it } from "vitest";
import { CURRENCY_CODES, CURRENCY_EXPONENT, isCurrencyCode } from "./currency";

describe("currency", () => {
  it("supports exactly MMK, USD and KHR", () => {
    expect(CURRENCY_CODES).toEqual(["MMK", "USD", "KHR"]);
  });

  it("uses whole units for MMK and KHR, 2 decimal places for USD", () => {
    expect(CURRENCY_EXPONENT).toEqual({ MMK: 0, USD: 2, KHR: 0 });
  });

  it.each(["MMK", "USD", "KHR"])("isCurrencyCode accepts %s", (code) => {
    expect(isCurrencyCode(code)).toBe(true);
  });

  it.each([["usd"], ["EUR"], [""], [" MMK"], [1], [null], [undefined], [{}]])(
    "isCurrencyCode rejects %j",
    (value) => {
      expect(isCurrencyCode(value)).toBe(false);
    },
  );
});
