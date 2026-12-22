import { appError } from "./appError";
import { CURRENCY_EXPONENT, type CurrencyCode } from "./currency";
import { fail, ok, type Result } from "./result";

/**
 * Domain money value. `amount` is an integer count of the currency's minor
 * units (1 / 10^CURRENCY_EXPONENT: 1 kyat or riel, 1/100 dollar), never a
 * float. Travels across JSON/forms as a string, not as this object.
 */
export type Money = Readonly<{ amount: bigint; currency: CurrencyCode }>;

/** Largest value a signed 64-bit DB column (Prisma BigInt) can hold. */
const MAX_MINOR_UNITS = 9_223_372_036_854_775_807n;
/** int64 max as input is at most 25 chars ("92,233,720,368,547,758.07"); anything longer is rejected before regex/BigInt work. */
const MAX_INPUT_LENGTH = 40;

// Integer part: "0", plain digits without a leading zero, or valid thousands grouping.
const INTEGER_PART = String.raw`(0|[1-9]\d{0,2}(,\d{3})+|[1-9]\d*)`;
const WHOLE_PATTERN = new RegExp(String.raw`^${INTEGER_PART}$`);
// Optional fraction: 1-2 digits.
const DECIMAL_PATTERN = new RegExp(String.raw`^${INTEGER_PART}(\.\d{1,2})?$`);
// Same valid integer part, so "1,23.456" gets the generic message, not "decimals".
const TOO_MANY_DECIMALS_PATTERN = new RegExp(
  String.raw`^${INTEGER_PART}\.\d{3,}$`,
);
const ANY_DECIMALS_PATTERN = new RegExp(String.raw`^${INTEGER_PART}\.\d+$`);

/** Burmese digits ၀-၉ (U+1040 to U+1049) as 0-9; all other text unchanged. */
export function toLatinDigits(text: string): string {
  return text.replace(/[\u1040-\u1049]/g, (digit) =>
    String(digit.charCodeAt(0) - 0x1040),
  );
}

/** "1234567" -> "1,234,567": commas between a whole number's thousands. */
export function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function invalid(message: string): Result<Money> {
  return fail(appError("VALIDATION", message));
}

/**
 * Parses a user-entered amount into minor units: "1,234.5" for a currency
 * with 2 decimals (USD), "1,234" for a whole-unit currency (MMK, KHR), which
 * rejects any decimal point. Burmese digits count as 0-9.
 */
export function parseAmount(
  input: string,
  currency: CurrencyCode,
): Result<Money> {
  const exponent = CURRENCY_EXPONENT[currency];
  const trimmed = input.trim();
  if (trimmed === "") return invalid("Amount is required");
  if (trimmed.length > MAX_INPUT_LENGTH) return invalid("Amount is too large");
  const text = toLatinDigits(trimmed);
  if (text.startsWith("-")) return invalid("Amount cannot be negative");
  if (exponent === 0) {
    if (!WHOLE_PATTERN.test(text)) {
      if (ANY_DECIMALS_PATTERN.test(text))
        return invalid("Enter a whole number, no decimals");
      return invalid("Enter a valid amount, e.g. 1,234");
    }
  } else if (!DECIMAL_PATTERN.test(text)) {
    if (TOO_MANY_DECIMALS_PATTERN.test(text))
      return invalid("At most 2 decimal places");
    return invalid("Enter a valid amount, e.g. 1,234.50");
  }

  const [integerPart, fractionPart = ""] = text.replace(/,/g, "").split(".");
  const amount = BigInt(integerPart + fractionPart.padEnd(exponent, "0"));
  if (amount > MAX_MINOR_UNITS) return invalid("Amount is too large");

  return ok({ amount, currency });
}

/**
 * "1,234.50" / "-0.05" (USD), "1,234" / "-5" (MMK, KHR). No Intl: exact for
 * any bigint and identical on server and browser.
 */
export function formatAmount(money: Money): string {
  const exponent = CURRENCY_EXPONENT[money.currency];
  const scale = 10n ** BigInt(exponent);
  const negative = money.amount < 0n;
  const abs = negative ? -money.amount : money.amount;
  const integerPart = groupThousands((abs / scale).toString());
  const fractionPart =
    exponent === 0
      ? ""
      : `.${(abs % scale).toString().padStart(exponent, "0")}`;
  return `${negative ? "-" : ""}${integerPart}${fractionPart}`;
}

/** "1,234 MMK" / "1,234.50 USD": the amount first, as everywhere in the UI. */
export function formatMoney(money: Money): string {
  return `${formatAmount(money)} ${money.currency}`;
}

/** Throws on mismatch: with one currency per group, mixing is a programmer bug. */
export function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return { amount: a.amount + b.amount, currency: a.currency };
}

export function subtractMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return { amount: a.amount - b.amount, currency: a.currency };
}

/** `currency` is required so an empty list still has a currency. */
export function sumMoney(
  items: readonly Money[],
  currency: CurrencyCode,
): Money {
  return items.reduce<Money>(addMoney, { amount: 0n, currency });
}

export function negate(money: Money): Money {
  return { amount: -money.amount, currency: money.currency };
}

export function isZero(money: Money): boolean {
  return money.amount === 0n;
}
