import { z } from "zod";
import { activityRow, recordActivity } from "@/features/activity/service";
import { toBalanceView } from "@/features/balance/balanceView";
import { listExpenses, purgeDeletedExpenses } from "@/features/expense/service";
import { listMembers } from "@/features/member/service";
import { listSettlements } from "@/features/settlement/service";
import { memberNameKey } from "@/features/member/schema";
import type { PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { fail, ok, type Result } from "@/lib/result";
import {
  canRestore,
  DELETED_KEEP_DAYS,
  purgeCutoff,
  restoreUntil,
} from "@/lib/retention";
import { idSchema, parseWith } from "@/lib/validation";
import { toGroupOverview, type GroupOverview } from "./groupOverview";
import { GROUPS_OVERVIEW_MAX, RECENT_GROUPS_MAX } from "./recentGroups";
import {
  createGroupSchema,
  deleteGroupSchema,
  deletedGroupDataSchema,
  renameGroupSchema,
  restoreGroupSchema,
} from "./schema";

/** What callers get back: shaped for the UI, never the raw DB row. */
export type Group = Readonly<{
  id: string;
  name: string;
  currency: CurrencyCode;
}>;

type GroupRow = { id: string; name: string; currency: string };

/** Logs the details on the server; the caller only ever sees a generic message. */
function unexpected(context: string, error: unknown): AppError {
  console.error(`[group] ${context}:`, error);
  return appError("UNEXPECTED", "Something went wrong. Please try again.");
}

function toGroup(row: GroupRow): Result<Group> {
  if (!isCurrencyCode(row.currency)) {
    return fail(
      unexpected(
        `stored currency is not supported (group ${row.id})`,
        new Error(`Unsupported currency: ${row.currency}`),
      ),
    );
  }
  return ok({ id: row.id, name: row.name, currency: row.currency });
}

/**
 * Validates untrusted input, then inserts the group, its members and their
 * activity entries (group.created, then member.added per member, in the
 * order typed) in one nested create, so all are written or none. Times step
 * by 1 ms in that order, so the member list (oldest first) and the activity
 * log (newest first) keep it. Never throws for expected failures.
 */
export async function createGroup(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Group>> {
  const parsed = parseWith(createGroupSchema, input);
  if (!parsed.ok) return parsed;
  const { name, currency, members = [] } = parsed.value;
  const start = Date.now();
  const at = (step: number) => new Date(start + step);

  try {
    const row = await db.group.create({
      data: {
        name,
        currency,
        members: {
          create: members.map((memberName, index) => ({
            name: memberName,
            nameKey: memberNameKey(memberName),
            createdAt: at(index + 1),
          })),
        },
        activities: {
          create: [
            {
              ...activityRow({ kind: "group.created", data: { name } }),
              createdAt: at(0),
            },
            ...members.map((memberName, index) => ({
              ...activityRow({
                kind: "member.added",
                data: { name: memberName },
              }),
              createdAt: at(index + 1),
            })),
          ],
        },
      },
    });
    return toGroup(row);
  } catch (error) {
    return fail(unexpected("createGroup failed", error));
  }
}

/** Validates the id (malformed -> VALIDATION), then reads (missing -> NOT_FOUND). */
export async function getGroup(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Group>> {
  const id = parseWith(idSchema, input);
  if (!id.ok) return id;

  try {
    const row = await db.group.findUnique({ where: { id: id.value } });
    if (!row) return fail(appError("NOT_FOUND", "Group not found"));
    return toGroup(row);
  } catch (error) {
    return fail(unexpected("getGroup failed", error));
  }
}

/**
 * Validates, then in one transaction reads the group (missing -> NOT_FOUND),
 * renames it and writes a group.renamed entry with the old and the new name.
 * The same name as now (after trimming) is a success with no write and no
 * entry; a change of case is a rename. The stored row is shaped before any
 * write, so a row the app can't read (unsupported currency) is not changed.
 */
export async function renameGroup(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Group>> {
  const parsed = parseWith(renameGroupSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId, name } = parsed.value;

  try {
    return await db.$transaction(async (tx): Promise<Result<Group>> => {
      const row = await tx.group.findUnique({ where: { id: groupId } });
      if (!row) return fail(appError("NOT_FOUND", "Group not found"));
      const current = toGroup(row);
      if (!current.ok || row.name === name) return current;

      await tx.group.update({
        where: { id: groupId },
        data: { name },
        select: { id: true },
      });
      await recordActivity(tx, groupId, {
        kind: "group.renamed",
        data: { from: row.name, to: name },
      });
      return ok({ ...current.value, name });
    });
  } catch (error) {
    return fail(unexpected("renameGroup failed", error));
  }
}

/**
 * Deletes the group and every row that belongs to it, and keeps a copy of
 * them all (DeletedGroup, same id) for restoreGroup, in one transaction:
 * activity, settlements, expense participants, expenses, deleted-expense
 * copies, members, then the group. Children go first because every foreign
 * key is Restrict (no cascade). The copy is written only after the counted
 * delete removed the group, so two deletes at once make one copy. A failure
 * at any step, the copy included, rolls back all of it. A missing (or already
 * deleted) group -> NOT_FOUND, with nothing deleted. No activity entry: the
 * log goes with the group. If a child row were added in between, the group
 * delete's foreign key would refuse it, so the transaction rolls back and the
 * caller gets UNEXPECTED; SQLite holds the write lock from the first delete,
 * so that should not happen. Copies past keeping are removed first, the
 * expense copies too, so none goes into this copy.
 */
export async function deleteGroup(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = parseWith(deleteGroupSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId } = parsed.value;
  const now = new Date();
  await purgeDeletedGroups(db, now);
  await purgeDeletedExpenses(db, now);

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        const current = await tx.group.findUnique({
          where: { id: groupId },
          include: {
            members: true,
            expenses: { include: { participants: true } },
            settlements: true,
            activities: true,
            deletedExpenses: true,
          },
        });
        if (!current) return fail(appError("NOT_FOUND", "Group not found"));

        await tx.activity.deleteMany({ where: { groupId } });
        await tx.settlement.deleteMany({ where: { groupId } });
        await tx.expenseParticipant.deleteMany({
          where: { expense: { groupId } },
        });
        await tx.expense.deleteMany({ where: { groupId } });
        await tx.deletedExpense.deleteMany({ where: { groupId } });
        await tx.member.deleteMany({ where: { groupId } });
        const { count } = await tx.group.deleteMany({ where: { id: groupId } });
        if (count === 0) {
          return fail(appError("NOT_FOUND", "Group not found"));
        }
        await tx.deletedGroup.create({
          data: {
            id: groupId,
            data: JSON.stringify(z.encode(deletedGroupDataSchema, current)),
            deletedAt: now,
          },
        });
        return ok({ id: groupId });
      },
    );
  } catch (error) {
    return fail(unexpected("deleteGroup failed", error));
  }
}

const RESTORE_GONE = `Can't restore: already restored, or deleted more than ${DELETED_KEEP_DAYS} days ago.`;

/**
 * Removes for good every group copy that can no longer be restored
 * (src/lib/retention.ts). Runs before group deletes and restores and on each
 * group page load, outside their transactions; a failure is logged and
 * ignored, as the next run tries again.
 */
export async function purgeDeletedGroups(
  db: PrismaClient,
  now: Date,
): Promise<void> {
  try {
    await db.deletedGroup.deleteMany({
      where: { deletedAt: { lte: purgeCutoff(now) } },
    });
  } catch (error) {
    unexpected("purgeDeletedGroups failed", error);
  }
}

/** A deleted group that can still be restored. */
export type DeletedGroup = Readonly<{
  id: string;
  /** The first moment it can't be restored any more. */
  restoreUntil: Date;
}>;

/**
 * Whether this group was deleted and can still be restored, for the page
 * behind its link. Malformed id -> VALIDATION; a group that is not deleted,
 * never existed or is past keeping -> getGroup's NOT_FOUND.
 */
export async function getDeletedGroup(
  db: PrismaClient,
  input: unknown,
): Promise<Result<DeletedGroup>> {
  const id = parseWith(idSchema, input);
  if (!id.ok) return id;
  const now = new Date();

  try {
    const row = await db.deletedGroup.findUnique({
      where: { id: id.value },
      select: { id: true, deletedAt: true },
    });
    if (!row || !canRestore(row.deletedAt, now)) {
      return fail(appError("NOT_FOUND", "Group not found"));
    }
    return ok({ id: row.id, restoreUntil: restoreUntil(row.deletedAt) });
  } catch (error) {
    return fail(unexpected("getDeletedGroup failed", error));
  }
}

/**
 * Puts a deleted group back from its copy: every row with its old id and
 * times, plus a group.restored entry. One transaction, in this order: the
 * checks (the copy exists, can still be restored, can be read), the counted
 * delete of the copy, then the writes, parents first (foreign keys). Checks
 * come first because a returned fail() commits what ran before it, and a
 * refused restore must keep its copy. A missing copy (never deleted, already
 * restored, or removed for good), one past keeping, or one gone between the
 * read and its delete (another restore won) -> the same NOT_FOUND. Expense
 * copies that passed keeping while the group was deleted are left out: they
 * are gone for good. A copy that can't be read throws, so it is kept, and the
 * caller gets UNEXPECTED.
 */
export async function restoreGroup(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = parseWith(restoreGroupSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId } = parsed.value;
  const now = new Date();
  await purgeDeletedGroups(db, now);

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        const row = await tx.deletedGroup.findUnique({
          where: { id: groupId },
        });
        if (!row || !canRestore(row.deletedAt, now)) {
          return fail(appError("NOT_FOUND", RESTORE_GONE));
        }
        const copy = deletedGroupDataSchema.parse(JSON.parse(row.data));
        const { count } = await tx.deletedGroup.deleteMany({
          where: { id: groupId },
        });
        if (count === 0) return fail(appError("NOT_FOUND", RESTORE_GONE));

        const inGroup = <T extends object>(rows: readonly T[]) =>
          rows.map((one) => ({ ...one, groupId }));
        // Rows are spread, never listed by column, so a column added to the
        // copy's schema is also written back.
        const {
          members,
          expenses: copiedExpenses,
          settlements,
          activities,
          deletedExpenses,
          ...group
        } = copy;
        await tx.group.create({ data: { ...group, id: groupId } });
        await tx.member.createMany({ data: inGroup(members) });
        const expenses = [];
        const participants = [];
        for (const { participants: sharing, ...expense } of copiedExpenses) {
          expenses.push(expense);
          for (const person of sharing) {
            participants.push({ ...person, expenseId: expense.id });
          }
        }
        await tx.expense.createMany({ data: inGroup(expenses) });
        await tx.expenseParticipant.createMany({ data: participants });
        await tx.settlement.createMany({ data: inGroup(settlements) });
        await tx.activity.createMany({ data: inGroup(activities) });
        await tx.deletedExpense.createMany({
          data: inGroup(
            deletedExpenses.filter((one) => canRestore(one.deletedAt, now)),
          ),
        });
        await recordActivity(tx, groupId, {
          kind: "group.restored",
          data: { name: copy.name },
        });
        return ok({ id: groupId });
      },
    );
  } catch (error) {
    return fail(unexpected("restoreGroup failed", error));
  }
}

/** The recent-groups list of one device. */
const recentIdsSchema = z.array(idSchema).max(RECENT_GROUPS_MAX);

/** One batch of that list: an overview loads each group whole. */
const overviewIdsSchema = z.array(idSchema).max(GROUPS_OVERVIEW_MAX);

/**
 * When each group last changed: its newest activity entry (every change writes
 * one, in the same transaction), else the group's own createdAt (a group from
 * before the activity log). Malformed input -> VALIDATION; ids with no group
 * (deleted, never existed) are left out.
 */
export async function getGroupsUpdatedAt(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Record<string, Date>>> {
  const ids = parseWith(recentIdsSchema, input);
  if (!ids.ok) return ids;
  if (ids.value.length === 0) return ok({});

  try {
    const rows = await db.group.findMany({
      where: { id: { in: ids.value } },
      select: {
        id: true,
        createdAt: true,
        activities: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { createdAt: true },
        },
      },
    });
    const updatedAt: Record<string, Date> = {};
    for (const row of rows) {
      updatedAt[row.id] = row.activities[0]?.createdAt ?? row.createdAt;
    }
    return ok(updatedAt);
  } catch (error) {
    return fail(unexpected("getGroupsUpdatedAt failed", error));
  }
}

/**
 * The home page's overview of some of this device's groups: for each id, the
 * group header's summary line and where the group stands (groupOverview.ts).
 * Malformed input or more than GROUPS_OVERVIEW_MAX ids -> VALIDATION; an id with
 * no group, or one whose rows fail to load, is left out.
 */
export async function getGroupsOverview(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Record<string, GroupOverview>>> {
  const ids = parseWith(overviewIdsSchema, input);
  if (!ids.ok) return ids;

  const overview: Record<string, GroupOverview> = {};
  for (const id of ids.value) {
    const one = await getGroupOverview(db, id);
    if (one) overview[id] = one;
  }
  return ok(overview);
}

/**
 * One group's overview, loaded as the group page loads it (expenses, then
 * settlements, then members, so every member id in the first two is in the
 * last: a member with either can't be removed). null when the group is gone
 * or a load fails; the services and toBalanceView have logged a failure.
 */
async function getGroupOverview(
  db: PrismaClient,
  id: string,
): Promise<GroupOverview | null> {
  const group = await getGroup(db, id);
  if (!group.ok) return null;
  const expenses = await listExpenses(db, id);
  if (!expenses.ok) return null;
  const settlements = await listSettlements(db, id);
  if (!settlements.ok) return null;
  const members = await listMembers(db, id);
  if (!members.ok) return null;
  const balance = toBalanceView({
    groupId: id,
    currency: group.value.currency,
    members: members.value,
    expenses: expenses.value,
    settlements: settlements.value,
  });
  if (!balance.ok) return null;
  return toGroupOverview({
    currency: group.value.currency,
    memberCount: members.value.length,
    expenseAmounts: expenses.value.map((expense) => expense.amount),
    settlements: settlements.value,
    transferCount: balance.value.transfers.length,
    members: balance.value.members,
  });
}
