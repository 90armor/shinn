import type { CurrencyCode } from "@/lib/currency";
import { SHARES_MAX } from "@/lib/limits";
import { parseAmount, toLatinDigits } from "@/lib/money";

// How one typed split row reads: the server's check (schema.ts) and the
// preview (splitPreview.ts) share it. No zod, so the browser can load it.

const SHARE_FORMAT = `Enter a whole number from 1 to ${SHARES_MAX}`;
const SHARE_RANGE = `A share must be from 1 to ${SHARES_MAX}`;

/** An exact amount row: a parseAmount Result in minor units (>= 0). */
export function readExactRow(
  text: string,
  currency: CurrencyCode,
): { ok: true; value: bigint } | { ok: false; message: string } {
  const parsed = parseAmount(text, currency);
  return parsed.ok
    ? { ok: true, value: parsed.value.amount }
    : { ok: false, message: parsed.error.message };
}

/**
 * A share row: 1-3 digits, 0-9 or Burmese (so "007" is 7; no sign, exponent or
 * decimals), at most SHARES_MAX. A small count, unlike an exact amount, which
 * follows the Amount field's rules (no leading zeros).
 */
export function readShareRow(
  text: string,
): { ok: true; value: bigint } | { ok: false; message: string } {
  const digits = toLatinDigits(text);
  if (!/^\d{1,3}$/.test(digits)) return { ok: false, message: SHARE_FORMAT };
  const value = BigInt(digits);
  return value > BigInt(SHARES_MAX)
    ? { ok: false, message: SHARE_RANGE }
    : { ok: true, value };
}
