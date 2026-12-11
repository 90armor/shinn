export const CURRENCY_CODES = ["MMK", "USD", "KHR"] as const;

export type CurrencyCode = (typeof CURRENCY_CODES)[number];

/**
 * Decimal places per currency. Minor unit = 1 / 10^exponent. MMK and KHR are
 * whole units (no decimals in everyday use), so an equal split never leaves a
 * share of a fraction of a kyat or riel.
 */
export const CURRENCY_EXPONENT: Record<CurrencyCode, 0 | 2> = {
  MMK: 0,
  USD: 2,
  KHR: 0,
};

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return (
    typeof value === "string" &&
    (CURRENCY_CODES as readonly string[]).includes(value)
  );
}
