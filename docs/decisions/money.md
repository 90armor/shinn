# Money decisions

Condensed (chore/condense-money-decisions). Index and where to add entries: [docs/decisions.md](../decisions.md).

## Money type and currencies

### Integer minor units in a bigint

Money is stored and computed as integer minor units (1/10^exponent of its currency: 1 kyat or riel, 1/100 dollar) in a `bigint`, typed `Money = Readonly<{ amount: bigint; currency: CurrencyCode }>` (`src/lib/money.ts`); the amount columns are Prisma `BigInt` (int64, `prisma/schema.prisma`). Across JSON/forms, amounts travel as strings. Why: binary floating point cannot represent 0.10 exactly and drifts on sums, and bigint is not JSON-serializable. Rejected: Prisma `Int`, because it is 32-bit (max 2,147,483,647 minor units: ≈ 2.1 billion MMK/KHR, below the 9,999,999,999 cap of one amount; ≈ 21.5M USD), too small for MMK/KHR group totals; Prisma `Decimal`, because SQLite has no true decimal type. (feat/shared-lib; fix/currency-decimals)

### Currencies and exponents

Supported currencies are MMK, USD and KHR; one currency per group, no FX conversion. `CURRENCY_EXPONENT` is `Record<CurrencyCode, 0 | 2>` = `{ MMK: 0, USD: 2, KHR: 0 }`, not `Record<CurrencyCode, number>`: `parseAmount` handles exponent 0 and otherwise accepts at most 2 decimals (`DECIMAL_PATTERN`), so adding a currency with a different exponent must fail typecheck rather than silently mis-scale amounts. Arithmetic helpers (`addMoney`, `subtractMoney`, `sumMoney`) throw on a currency mismatch rather than returning a Result. Why: MMK and KHR have no decimals in everyday use; with exponent 2 the app showed "MMK 1,500.00", accepted "1.50", and `splitEqually` gave MMK 100 between 3 as 33.34 / 33.33 / 33.33, shares nobody can pay, while an MMK/KHR minor unit of 1 kyat/riel leaves a whole-kyat split remainder (34 / 33 / 33); USD is unchanged. Under one currency per group a mismatch is a programmer bug, not user input. (feat/shared-lib; fix/currency-decimals)

## Parsing and formatting amounts

### parseAmount is strict

`parseAmount` is strict: no sign, no exponent, at most 2 decimals for USD and none for MMK/KHR (any decimal point is rejected, even "1.00"), commas only as valid thousands groups, no leading zeros (`007`, `00`, `0,001` rejected; `0` accepted, and `0.05` in USD), and capped at int64 max minor units so every parsed value fits the DB column. It rejects input longer than 40 characters (int64 max formatted is 25) before running the regex or `BigInt`, and returns a `Result`, never throws. Burmese digits ၀-၉ (U+1040 to U+1049) count as 0-9 (`toLatinDigits`, after the length check); the letter ဝ (U+101D), which looks like ၀, is rejected. USD's "At most 2 decimal places" message only fires when the integer part is valid: `TOO_MANY_DECIMALS_PATTERN` reuses the shared integer-part regex source `INTEGER_PART`, so malformed input like `1,23.456` gets the generic "Enter a valid amount" message. MMK/KHR give "Enter a whole number, no decimals" when a valid integer part is followed by a decimal point and only digits, at least one (`1.5`, `1.00`), otherwise "Enter a valid amount, e.g. 1,234" (`1.`, `.5`); their amount field shows `inputMode="numeric"`, placeholder "1,000" and "Whole numbers only, at most 9,999,999,999". Why: huge strings cost no conversion work, and a decimals hint on malformed input would mislead. (feat/shared-lib; fix/currency-decimals; claude/project-thread-96pt5t)

### Formatting without Intl

`formatAmount`/`formatMoney` avoid `Intl` entirely: grouping is done by hand on the bigint's string form, and `parseAmount` / `formatAmount` read the exponent, no hard-coded 100 (`formatAmount` scales by `10n ** BigInt(exponent)`; `parseAmount` pads the decimals to `exponent` digits). `formatMoney` gives `1,234 MMK` / `1,234.50 USD` (amount, ASCII space, code; negatives `-1,234 MMK` / `-1,234.50 USD`, never a negative zero). Until 2026-12-21 the code came first (`MMK 1,234`); it moved after the amount so every screen reads the same (HANDOFF decision 31; fix/money-format). The settle form's hidden amount is `formatAmount` without commas (`toAmountFieldValue`, `src/features/settlement/formState.ts`). Why: output stays exact for any size (no loss above 2^53) and byte-identical on server and in every browser, so there is no hydration mismatch. (feat/shared-lib; fix/currency-decimals)

### Amount cap and the int64 sum bound

One expense or settlement amount is capped at `amountMaxMinorUnits(currency)` = 10 integer digits in every currency (user's choice): 9,999,999,999 MMK/KHR (`9_999_999_999n`), 9,999,999,999.99 USD (`999_999_999_999n`) (`src/lib/limits.ts`), enforced by `positiveAmountSchema(currency)` (`src/lib/validation.ts`) after `parseAmount`. `AMOUNT_MAX_MINOR_UNITS = 999_999_999_999n` stays as the largest cap of any currency, the bound the int64 overflow analysis below and the split/balance tests use; `parseAmount`'s own int64 cap stays as the generic bound. Balances are computed in JS `bigint` (exact, no overflow; `computeNetBalances`, `src/lib/balance.ts`), not with SQL `SUM`. Why: sums of many amounts can exceed int64 even though each parsed amount fits. int64 max is 9,223,372,036,854,775,807, so 9,223,372,036,854,775,807 / 999,999,999,999 ≈ 9.2 million max-size amounts (expenses and settlements) fit before an int64 sum (e.g. SQLite `SUM`, which errors with "integer overflow") could overflow — far beyond any group here; MMK's and KHR's cap is 100 times smaller in minor units, so the analysis still holds. (feat/expense; fix/currency-decimals)

## zod

### zod 4.6.7, approved by the user

`zod` 4.6.7 (npm `latest` at the time, pinned exact) validates input. `parseWith` wraps `safeParse` into a `Result` with a field → message map so server code returns errors instead of throwing, and uses `Object.hasOwn` so field names like `constructor`/`toString` are not shadowed by `Object.prototype`. Why: the user explicitly approved `zod` as an exception to "no unrequested dependency." (feat/shared-lib)

## Whole-unit MMK/KHR

### Migration `mmk_khr_whole_units`

Migration `20261211090000_mmk_khr_whole_units`, written by hand, changes every stored amount in MMK and KHR groups only to `MAX(1, (amount + 50) / 100)`: round half up (user's choice), at least 1 because an amount is always > 0. That is `Expense.amount`, `Settlement.amount`, and in `Activity.data` the `amount` of expense.added/updated/deleted and payment.recorded/undone plus expense.updated's `before.amount`, kept as a decimal string (`json_set` + `CAST … AS TEXT`) so `activityEntrySchema` still reads it. Only a digits-only string amount is converted: a row the app cannot read (invalid JSON, a missing or non-digit amount; never written by the app, but reads handle it as `entry: null`) is left as it is, behind a `CASE WHEN json_valid("data") …` guard. Tested in `src/server/wholeUnitsMigration.test.ts` (previous migrations, then rows, then this one, in memory); Prisma's own `migrate deploy` runs it in `test:e2e` on `./data/e2e.db`. Not reversible: it runs on `dev.db` / `docker.db` at the next `db:deploy` / `docker compose up`. Why: there is no schema change, and `migrate dev --create-only` would have opened dev.db; `json_set` raises "malformed JSON" and a failed `migrate deploy` stops the runner from starting; there is no production data yet. Limit: accepted effects on old rows: amounts and shares are rounded separately, so an old payment (33.33 → 33) can leave 1 kyat owed against a recomputed share of 34; an old expense at the old MMK cap (9,999,999,999.99) becomes 10,000,000,000, above the new cap, so editing it needs a smaller amount; old activity entries show the rounded amount, not what was typed. (fix/currency-decimals)

### Tests moved off MMK

Tests that pinned MMK as a 2-decimal currency were changed, not loosened. Where MMK only stood in for "some currency" (the money/validation tables, the expense and settlement schema/service fixtures, the expense edit formState), the fixture is now USD; the service fixtures swap groups (A USD, B MMK), and each "uses the group's currency" test checks that MMK "10" is stored as `10n` (`src/features/expense/service.test.ts`, `src/features/settlement/service.test.ts`). Where the test is about what an MMK group shows (activity text, expense row, Edit opener, Mark as paid), the fixtures are whole kyat and the expected text has no decimals. Why: USD still has 2 decimals, so the same decimal cases stay covered. (fix/currency-decimals)
