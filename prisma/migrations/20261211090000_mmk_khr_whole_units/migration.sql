-- MMK and KHR move from 1/100 units to whole units (CURRENCY_EXPONENT 0).
-- Every stored amount in an MMK or KHR group is divided by 100, rounded half
-- up, and kept at least 1 (an amount is always > 0). USD is unchanged.
-- Amounts are positive, so integer division truncates the same as floor.
-- Written by hand: there is no schema change. See docs/decisions.md.

UPDATE "Expense"
SET "amount" = MAX(1, ("amount" + 50) / 100)
WHERE "groupId" IN (SELECT "id" FROM "Group" WHERE "currency" IN ('MMK', 'KHR'));

UPDATE "Settlement"
SET "amount" = MAX(1, ("amount" + 50) / 100)
WHERE "groupId" IN (SELECT "id" FROM "Group" WHERE "currency" IN ('MMK', 'KHR'));

-- Activity snapshots keep the amount as a decimal string (bigint is not JSON).
UPDATE "Activity"
SET "data" = json_set(
  "data",
  '$.amount',
  CAST(MAX(1, (CAST(json_extract("data", '$.amount') AS INTEGER) + 50) / 100) AS TEXT)
)
WHERE "kind" IN ('expense.added', 'expense.updated', 'expense.deleted', 'payment.recorded', 'payment.undone')
  AND "groupId" IN (SELECT "id" FROM "Group" WHERE "currency" IN ('MMK', 'KHR'));

UPDATE "Activity"
SET "data" = json_set(
  "data",
  '$.before.amount',
  CAST(MAX(1, (CAST(json_extract("data", '$.before.amount') AS INTEGER) + 50) / 100) AS TEXT)
)
WHERE "kind" = 'expense.updated'
  AND "groupId" IN (SELECT "id" FROM "Group" WHERE "currency" IN ('MMK', 'KHR'));
