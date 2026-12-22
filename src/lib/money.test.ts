import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrencyCode } from "./currency";
import {
  addMoney,
  assertSameCurrency,
  formatAmount,
  formatMoney,
  groupThousands,
  isZero,
  negate,
  parseAmount,
  subtractMoney,
  sumMoney,
  toLatinDigits,
  type Money,
} from "./money";

const mmk = (amount: bigint): Money => ({ amount, currency: "MMK" });
const usd = (amount: bigint): Money => ({ amount, currency: "USD" });

const INT64_MAX = 9_223_372_036_854_775_807n;

describe("parseAmount", () => {
  it.each([
    ["1,234.5", 123450n],
    ["1234", 123400n],
    ["0.05", 5n],
    ["0", 0n],
    ["0.5", 50n],
    ["10.5", 1050n],
    [" 12.30 ", 1230n],
    ["1,234,567.89", 123456789n],
    ["999,999,999.99", 99999999999n],
    ["92,233,720,368,547,758.07", INT64_MAX],
  ])("accepts %j", (input, expected) => {
    expect(parseAmount(input, "USD")).toEqual({
      ok: true,
      value: { amount: expected, currency: "USD" },
    });
  });

  it("keeps the requested currency", () => {
    expect(parseAmount("1", "KHR")).toEqual({
      ok: true,
      value: { amount: 1n, currency: "KHR" },
    });
  });

  it.each([
    "",
    "   ",
    "-1",
    "-0.01",
    "+1",
    ".5",
    "1.",
    "1.234",
    "0.001",
    "1e3",
    "1E3",
    "NaN",
    "Infinity",
    "abc",
    "12a",
    "MMK 12",
    "1,23",
    "1,2345",
    ",123",
    "123,",
    "1,234,56",
    "12 34",
    "007",
    "00",
    "00.5",
    "0,001",
    "0x10",
    "92,233,720,368,547,758.08",
  ])("rejects %j", (input) => {
    const result = parseAmount(input, "USD");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION");
      expect(result.error.message).not.toBe("");
    }
  });
});

describe("Burmese digits", () => {
  it.each<[string, CurrencyCode, bigint]>([
    ["၄၅၀၀၀", "MMK", 45000n],
    ["၄၅,၀၀၀", "MMK", 45000n],
    ["၁၂၃၄၅၆၇၈၉၀", "MMK", 1234567890n],
    ["၁၂.၅၀", "USD", 1250n],
    ["1၂", "USD", 1200n],
  ])("parseAmount accepts %j in %s", (input, currency, amount) => {
    expect(parseAmount(input, currency)).toEqual({
      ok: true,
      value: { amount, currency },
    });
  });

  // The usual rules still hold; U+101D is a letter that looks like the zero.
  it.each(["၀၀၇", "-၁", "၁,၂", "\u101d"])("parseAmount rejects %j", (input) => {
    expect(parseAmount(input, "MMK").ok).toBe(false);
  });

  it("toLatinDigits changes only the ten Burmese digits", () => {
    expect(toLatinDigits("၀၁၂၃၄၅၆၇၈၉")).toBe("0123456789");
    // The letter before the digits, the sign after them, other digits (Shan).
    const other = "\u101d\u103f\u104a\u1090 12,3.4 ကျပ်";
    expect(toLatinDigits(other)).toBe(other);
  });
});

describe("groupThousands", () => {
  it.each([
    ["", ""],
    ["0", "0"],
    ["999", "999"],
    ["1000", "1,000"],
    ["1234567", "1,234,567"],
    ["00000", "00,000"],
  ])("%j -> %j", (digits, expected) => {
    expect(groupThousands(digits)).toBe(expected);
  });
});

describe("parseAmount error messages", () => {
  it.each([
    ["1,23.456", "Enter a valid amount, e.g. 1,234.50"],
    ["1,234.567", "At most 2 decimal places"],
  ])("%j -> %j", (input, message) => {
    expect(parseAmount(input, "USD")).toEqual({
      ok: false,
      error: { code: "VALIDATION", message },
    });
  });
});

describe("parseAmount over-long input", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects a 10,000-digit string", () => {
    expect(parseAmount("9".repeat(10_000), "MMK")).toEqual({
      ok: false,
      error: { code: "VALIDATION", message: "Amount is too large" },
    });
  });

  it("rejects over-long input before converting it to BigInt", () => {
    const bigIntSpy = vi.spyOn(globalThis, "BigInt");
    expect(parseAmount("9".repeat(10_000), "MMK").ok).toBe(false);
    expect(bigIntSpy).not.toHaveBeenCalled();
  });

  it("still accepts exactly int64 max and rejects one minor unit above", () => {
    expect(parseAmount("92,233,720,368,547,758.07", "USD")).toEqual({
      ok: true,
      value: { amount: INT64_MAX, currency: "USD" },
    });
    expect(parseAmount("92,233,720,368,547,758.08", "USD")).toEqual({
      ok: false,
      error: { code: "VALIDATION", message: "Amount is too large" },
    });
  });
});

describe("formatAmount / formatMoney", () => {
  it.each([
    [0n, "0.00"],
    [1n, "0.01"],
    [10n, "0.10"],
    [100n, "1.00"],
    [123450n, "1,234.50"],
    [100000n, "1,000.00"],
    [99999999999n, "999,999,999.99"],
    [INT64_MAX, "92,233,720,368,547,758.07"],
    [-5n, "-0.05"],
    [-1n, "-0.01"],
    [-100n, "-1.00"],
    [-123450n, "-1,234.50"],
  ])("formatAmount(%s) === %j", (amount, expected) => {
    expect(formatAmount(usd(amount))).toBe(expected);
  });

  it("formatMoney shows the amount first, then the currency code after a plain space", () => {
    expect(formatMoney(mmk(123450n))).toBe("123,450 MMK");
    expect(formatMoney(usd(-123450n))).toBe("-1,234.50 USD");
    expect(formatMoney({ amount: 0n, currency: "KHR" })).toBe("0 KHR");
  });

  it("negating zero never prints -0", () => {
    const negZero = negate(mmk(0n));
    expect(negZero.amount).toBe(0n);
    expect(formatAmount(negZero)).toBe("0");
    expect(formatMoney(negZero)).toBe("0 MMK");
    expect(formatAmount(negate(usd(0n)))).toBe("0.00");
  });
});

describe("whole-unit currencies (MMK, KHR: no decimals)", () => {
  const wholeUnit: CurrencyCode[] = ["MMK", "KHR"];

  it.each([
    ["1,500", 1500n],
    ["1500", 1500n],
    ["0", 0n],
    ["1", 1n],
    [" 12 ", 12n],
    ["1,234,567", 1234567n],
    ["9,223,372,036,854,775,807", INT64_MAX],
  ])("accepts %j as %s", (input, expected) => {
    for (const currency of wholeUnit) {
      expect(parseAmount(input, currency)).toEqual({
        ok: true,
        value: { amount: expected, currency },
      });
    }
  });

  it.each([
    ["1.50", "Enter a whole number, no decimals"],
    ["1.5", "Enter a whole number, no decimals"],
    ["1.00", "Enter a whole number, no decimals"],
    ["1,234.567", "Enter a whole number, no decimals"],
    [".5", "Enter a valid amount, e.g. 1,234"],
    ["1.", "Enter a valid amount, e.g. 1,234"],
    ["abc", "Enter a valid amount, e.g. 1,234"],
    ["1,23", "Enter a valid amount, e.g. 1,234"],
    ["007", "Enter a valid amount, e.g. 1,234"],
    ["-1", "Amount cannot be negative"],
    ["9,223,372,036,854,775,808", "Amount is too large"],
  ])("rejects %j with %j", (input, message) => {
    for (const currency of wholeUnit) {
      expect(parseAmount(input, currency)).toEqual({
        ok: false,
        error: { code: "VALIDATION", message },
      });
    }
  });

  it.each([
    [0n, "0"],
    [1n, "1"],
    [999n, "999"],
    [1000n, "1,000"],
    [1500n, "1,500"],
    [1234567n, "1,234,567"],
    [-1500n, "-1,500"],
    [INT64_MAX, "9,223,372,036,854,775,807"],
  ])("formatAmount(%s) === %j", (amount, expected) => {
    for (const currency of wholeUnit) {
      expect(formatAmount({ amount, currency })).toBe(expected);
    }
  });

  it("formatMoney never shows decimals", () => {
    expect(formatMoney(mmk(631192n))).toBe("631,192 MMK");
    expect(formatMoney({ amount: -5n, currency: "KHR" })).toBe("-5 KHR");
  });
});

describe("round-trip parseAmount(formatAmount(x))", () => {
  const values: bigint[] = [
    0n,
    1n,
    10n,
    99n,
    100n,
    123450n,
    99999999999n, // 999,999,999.99
    2n ** 31n - 1n,
    2n ** 31n,
    2n ** 31n + 1n,
    500_000_000_000n, // 5,000,000,000.00 MMK
    2n ** 53n + 1n, // beyond Number.MAX_SAFE_INTEGER
    INT64_MAX,
  ];

  it.each(values)("round-trips %s minor units", (amount) => {
    const currencies: CurrencyCode[] = ["MMK", "USD", "KHR"];
    for (const currency of currencies) {
      const money: Money = { amount, currency };
      expect(parseAmount(formatAmount(money), currency)).toEqual({
        ok: true,
        value: money,
      });
    }
  });
});

describe("arithmetic", () => {
  it("addMoney / subtractMoney", () => {
    expect(addMoney(mmk(150n), mmk(250n))).toEqual(mmk(400n));
    expect(subtractMoney(mmk(150n), mmk(250n))).toEqual(mmk(-100n));
  });

  it("works above 2^53 without precision loss", () => {
    const big = mmk(2n ** 53n);
    expect(addMoney(big, mmk(1n))).toEqual(mmk(2n ** 53n + 1n));
  });

  it("sumMoney sums a list and returns zero for an empty list", () => {
    expect(sumMoney([mmk(1n), mmk(2n), mmk(3n)], "MMK")).toEqual(mmk(6n));
    expect(sumMoney([], "USD")).toEqual(usd(0n));
  });

  it("negate and isZero", () => {
    expect(negate(mmk(5n))).toEqual(mmk(-5n));
    expect(negate(mmk(-5n))).toEqual(mmk(5n));
    expect(isZero(mmk(0n))).toBe(true);
    expect(isZero(mmk(1n))).toBe(false);
    expect(isZero(mmk(-1n))).toBe(false);
  });
});

describe("mixed currencies", () => {
  it("assertSameCurrency throws on mismatch and passes on match", () => {
    expect(() => assertSameCurrency(mmk(1n), usd(1n))).toThrow(
      "Currency mismatch: MMK vs USD",
    );
    expect(() => assertSameCurrency(mmk(1n), mmk(2n))).not.toThrow();
  });

  it("addMoney / subtractMoney throw on mismatch", () => {
    expect(() => addMoney(mmk(1n), usd(1n))).toThrow("Currency mismatch");
    expect(() => subtractMoney(usd(1n), mmk(1n))).toThrow("Currency mismatch");
  });

  it("sumMoney throws when any item differs from the given currency", () => {
    expect(() => sumMoney([mmk(1n), usd(1n)], "MMK")).toThrow(
      "Currency mismatch",
    );
    expect(() => sumMoney([mmk(1n)], "KHR")).toThrow("Currency mismatch");
  });
});
