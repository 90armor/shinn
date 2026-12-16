-- Adds the per-person note of an exact split: what the person had ("Latte").
-- ExpenseParticipant.note is trimmed text or null; always null for equal and
-- shares (checked by the expense schema and on read). An added column, so no
-- table is rebuilt: every existing row reads as having no note.
-- See docs/decisions/expense-split.md.

-- AlterTable
ALTER TABLE "ExpenseParticipant" ADD COLUMN "note" TEXT;
