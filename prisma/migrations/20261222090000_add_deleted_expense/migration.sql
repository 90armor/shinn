-- Keeps a copy of each deleted expense for 7 days, so it can be restored
-- (src/lib/retention.ts). A new table only: no existing row changes.
-- See docs/decisions/expenses.md.

-- CreateTable
CREATE TABLE "DeletedExpense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "deletedAt" DATETIME NOT NULL,
    CONSTRAINT "DeletedExpense_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "DeletedExpense_groupId_idx" ON "DeletedExpense"("groupId");

-- CreateIndex
CREATE INDEX "DeletedExpense_deletedAt_idx" ON "DeletedExpense"("deletedAt");

