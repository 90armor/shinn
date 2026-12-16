/**
 * Input limits shared by server validation (validation.ts) and client forms
 * (e.g. a hint). Kept free of zod so client code can import it without pulling
 * zod into the browser bundle.
 */

import { CURRENCY_EXPONENT, type CurrencyCode } from "./currency";

/** Member name, in visible characters (graphemes), not UTF-16 code units. */
export const MEMBER_NAME_MAX_LENGTH = 40;

/** Group name, in visible characters (graphemes), not UTF-16 code units. */
export const GROUP_NAME_MAX_LENGTH = 60;

/**
 * Backstop: a name may also use at most (max length x this) UTF-16 code units,
 * because one grapheme can be any length (e.g. "a" + 200 combining marks).
 */
export const NAME_MAX_CODE_UNITS_PER_CHAR = 4;

/** Optional expense description, in UTF-16 code units (an input's maxLength). */
export const DESCRIPTION_MAX_LENGTH = 100;

/** Optional per-person note of an exact split, in UTF-16 code units (an input's maxLength). */
export const SPLIT_NOTE_MAX_LENGTH = 40;

/** Integer digits an amount may have: at most 9,999,999,999 in any currency. */
const AMOUNT_MAX_INTEGER_DIGITS = 10n;

/**
 * Largest expense or payment amount in the currency's minor units: 10 integer
 * digits, so 9,999,999,999 MMK/KHR and 9,999,999,999.99 USD.
 */
export function amountMaxMinorUnits(currency: CurrencyCode): bigint {
  return (
    10n ** (AMOUNT_MAX_INTEGER_DIGITS + BigInt(CURRENCY_EXPONENT[currency])) -
    1n
  );
}

/**
 * The largest `amountMaxMinorUnits` of any currency (USD's). Far below int64
 * max, so ~9.2 million max-size amounts still fit in an int64 sum (see
 * docs/decisions.md); the bound for the split and balance overflow tests.
 */
export const AMOUNT_MAX_MINOR_UNITS = 999_999_999_999n;

/**
 * How far back an expense date may go: the same day this many years ago (in
 * the user's time zone), up to today. A typo guard (2062 for 2026), not a
 * security bound; an edit may keep an older saved date.
 */
export const EXPENSE_DATE_MAX_YEARS_BACK = 1;

/** Most people who can share one expense; bounds untrusted id lists before any DB query. */
export const PARTICIPANTS_MAX = 100;

/**
 * Largest share one person can have in a "shares" split (whole numbers
 * from 1).
 */
export const SHARES_MAX = 100;

/**
 * Most entries a split form's per-member lists (hidden member ids, exact
 * amounts, share counts) may have. Only bounds untrusted input before any
 * per-row work; how many people share an expense is PARTICIPANTS_MAX. The form
 * sends about four entries per member (~0.7 KB), so 1000 members fit Next's
 * 1 MB Server Action body limit (see docs/decisions.md).
 */
export const SPLIT_ROWS_MAX = 1000;
