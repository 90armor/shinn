-- Keeps a copy of each deleted group for 7 days, so it can be restored
-- (src/lib/retention.ts). A new table only: no existing row changes.
-- See docs/decisions/groups-members.md.

-- CreateTable
CREATE TABLE "DeletedGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "data" TEXT NOT NULL,
    "deletedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "DeletedGroup_deletedAt_idx" ON "DeletedGroup"("deletedAt");
