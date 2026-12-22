import { z } from "zod";
import { activityRow, recordActivity } from "@/features/activity/service";
import { toBalanceView } from "@/features/balance/balanceView";
import { listExpenses } from "@/features/expense/service";
import { listMembers } from "@/features/member/service";
import { listSettlements } from "@/features/settlement/service";
import { memberNameKey } from "@/features/member/schema";
import type { PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { fail, ok, type Result } from "@/lib/result";
import { idSchema, parseWith } from "@/lib/validation";
import { toGroupOverview, type GroupOverview } from "./groupOverview";
import { RECENT_GROUPS_MAX } from "./recentGroups";
import {
  createGroupSchema,
  deleteGroupSchema,
  renameGroupSchema,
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
 * Deletes the group and every row that belongs to it, in one transaction:
 * activity, settlements, expense participants, expenses, deleted-expense
 * copies, members, then the group. Children go first because every foreign
 * key is Restrict (no cascade, no schema change). A failure at any step rolls back all of it. A missing (or
 * already deleted) group -> NOT_FOUND, with nothing deleted. No activity entry:
 * the log goes with the group. If a child row were added in between, the group
 * delete's foreign key would refuse it, so the transaction rolls back and the
 * caller gets UNEXPECTED; SQLite holds the write lock from the first delete,
 * so that should not happen.
 */
export async function deleteGroup(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = parseWith(deleteGroupSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId } = parsed.value;

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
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
        return ok({ id: groupId });
      },
    );
  } catch (error) {
    return fail(unexpected("deleteGroup failed", error));
  }
}

/** Up to RECENT_GROUPS_MAX group ids: the recent-groups list of one device. */
const groupIdsSchema = z.array(idSchema).max(RECENT_GROUPS_MAX);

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
  const ids = parseWith(groupIdsSchema, input);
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
 * The home page's overview of this device's groups: for each id, the group
 * header's summary line and where the group stands (groupOverview.ts).
 * Malformed input or more than RECENT_GROUPS_MAX ids -> VALIDATION; an id with
 * no group, or one whose rows fail to load, is left out.
 */
export async function getGroupsOverview(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Record<string, GroupOverview>>> {
  const ids = parseWith(groupIdsSchema, input);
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
  });
}
