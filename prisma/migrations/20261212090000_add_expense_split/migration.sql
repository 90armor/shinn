-- Adds the split: how an expense is shared. Expense.splitMode is "equal",
-- "exact" or "shares" (checked by the expense schema and on read);
-- ExpenseParticipant.value is null for equal, the participant's amount in
-- minor units for exact, their share count for shares. Added columns, so no
-- table is rebuilt: every existing expense reads as equal with null values.
-- See docs/decisions.md.

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN "splitMode" TEXT NOT NULL DEFAULT 'equal';

-- AlterTable
ALTER TABLE "ExpenseParticipant" ADD COLUMN "value" BIGINT;
