import { createHash } from "node:crypto";
import { recordActivity } from "@/features/activity/service";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";
import type { Money } from "@/lib/money";
import { fail, ok, type Result } from "@/lib/result";
import { canRestore, DELETED_KEEP_DAYS, purgeCutoff } from "@/lib/retention";
import type { ExactPart, ExpenseSplit } from "@/lib/split";
import { idSchema, parseWith } from "@/lib/validation";
import { expenseChanges } from "./expenseChanges";
import { expenseVersion } from "./expenseVersion";
import {
  addExpenseGroupSchema,
  addExpenseSchema,
  deleteExpenseSchema,
  deletedExpenseDataSchema,
  restoreExpenseSchema,
  SPLIT_MODES,
  type DeletedExpenseData,
  updateExpenseSchema,
  updateExpenseTargetSchema,
  type SplitMode,
} from "./schema";

/** What callers get back: shaped for the UI, never the raw DB row. */
export type ExpenseMember = Readonly<{ id: string; name: string }>;
export type Expense = Readonly<{
  id: string;
  description: string | null;
  /** The day it happened, "YYYY-MM-DD" (a calendar date, no time zone). */
  date: string;
  amount: Money;
  payer: ExpenseMember;
  /** The people sharing it, in member order. */
  participants: readonly ExpenseMember[];
  /** How it is shared; exact/shares parts are in member order too. */
  split: ExpenseSplit;
}>;

const memberSelect = { id: true, name: true } as const;

/** What expenseVersion needs of a saved expense, with the names. */
const versionSelect = {
  payerId: true,
  payer: { select: memberSelect },
  amount: true,
  description: true,
  date: true,
  splitMode: true,
  participants: {
    orderBy: [{ member: { createdAt: "asc" } }, { memberId: "asc" }],
    select: {
      value: true,
      note: true,
      member: { select: memberSelect },
    },
  },
} satisfies Prisma.ExpenseSelect;

/** Logs the details on the server; the caller only ever sees a generic message. */
function unexpected(context: string, error: unknown): AppError {
  console.error(`[expense] ${context}:`, error);
  return appError("UNEXPECTED", "Something went wrong. Please try again.");
}

function unsupportedCurrency(groupId: string, currency: string): AppError {
  return unexpected(
    `stored currency is not supported (group ${groupId})`,
    new Error(`Unsupported currency: ${currency}`),
  );
}

/**
 * Validates, then checks that the payer and every participant are members of
 * THIS group (ids come from the form and are untrusted), then inserts the
 * expense and its participants. Everything runs in one interactive
 * transaction: any failure after the expense row is written rolls it back.
 * A member's groupId never changes, so the membership check cannot go stale;
 * a member removed meanwhile fails the FK (Restrict) and rolls back too.
 * The form sends the same `expenseId` when it tries again after a lost answer.
 * If that expense is saved already, nothing is inserted: the same values
 * succeed again, others (or one deleted since) -> CONFLICT.
 */
export async function addExpense(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const target = parseWith(addExpenseGroupSchema, input);
  if (!target.ok) return target;
  const { groupId } = target.value;
  const sentId = target.value.expenseId;
  const expenseId = sentId ? savedId(groupId, sentId) : undefined;

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        const currency = await loadCurrency(tx, groupId);
        if (!currency.ok) return currency;

        // The date range is checked against the clock at this moment.
        const parsed = parseWith(
          addExpenseSchema(currency.value, { now: new Date() }),
          input,
        );
        if (!parsed.ok) return parsed;
        const { payerId, participantIds, amount, description, date, split } =
          parsed.value;

        if (expenseId) {
          const earlier = await findEarlierTry(tx, groupId, expenseId);
          if (!earlier.ok) return earlier;
          if (earlier.value !== null) {
            const version = expenseVersion({
              payerId,
              amount: amount.amount,
              description,
              date,
              split,
            });
            return earlier.value === version
              ? ok({ id: expenseId })
              : fail(appError("CONFLICT", ALREADY_SAVED));
          }
        }

        const payer = await checkMembers(tx, groupId, payerId, split);
        if (!payer.ok) return payer;
        const { payerName } = payer.value;

        const expense = await tx.expense.create({
          data: {
            id: expenseId, // undefined: Prisma makes one.
            groupId,
            payerId,
            amount: amount.amount,
            description,
            date,
            splitMode: split.mode,
          },
          select: { id: true },
        });
        await tx.expenseParticipant.createMany({
          data: participantRows(expense.id, split),
        });
        await recordActivity(tx, groupId, {
          kind: "expense.added",
          data: {
            description,
            amount: amount.amount.toString(),
            payer: payerName,
            participantCount: participantIds.length,
          },
        });
        return ok({ id: expense.id });
      },
    );
  } catch (error) {
    return fail(unexpected("addExpense failed", error));
  }
}

const ALREADY_SAVED =
  "Your earlier try was saved. To change it, edit it in Expenses. To add another one, press Add expense again.";

/**
 * The id an expense is saved under, made from the group's id and the one its
 * form sent: always the same for a retry. Not the sent id itself, or a forged
 * form could take an id that another group has, or needs back when it is
 * restored. Shaped as a UUID v4, as every id is (idSchema).
 */
function savedId(groupId: string, sentId: string): string {
  const hex = createHash("sha256").update(`${groupId} ${sentId}`).digest("hex");
  const variant = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/**
 * The version (expenseVersion) of the expense an earlier try saved under this
 * id, or null when there is none. Deleted since, its copy has the id: CONFLICT,
 * as adding it again would undo the delete and leave two rows with one id.
 */
async function findEarlierTry(
  tx: Prisma.TransactionClient,
  groupId: string,
  expenseId: string,
): Promise<Result<string | null>> {
  const where = { id: expenseId, groupId };
  const saved = await tx.expense.findFirst({ where, select: versionSelect });
  if (!saved) {
    const deleted = await tx.deletedExpense.count({ where });
    return deleted > 0 ? fail(appError("CONFLICT", ALREADY_SAVED)) : ok(null);
  }
  const split = storedSplit(saved.splitMode, saved.participants);
  if (!split) {
    return fail(
      unexpected(
        `stored split does not fit its mode (expense ${expenseId})`,
        new Error(`Bad split: mode ${saved.splitMode}`),
      ),
    );
  }
  return ok(expenseVersion({ ...saved, split }));
}

/** The group's currency; missing group -> NOT_FOUND, unknown stored code -> UNEXPECTED (logged). */
async function loadCurrency(
  tx: Prisma.TransactionClient,
  groupId: string,
): Promise<Result<CurrencyCode>> {
  const group = await tx.group.findUnique({
    where: { id: groupId },
    select: { currency: true },
  });
  if (!group) return fail(appError("NOT_FOUND", "Group not found"));
  if (!isCurrencyCode(group.currency)) {
    return fail(unsupportedCurrency(groupId, group.currency));
  }
  return ok(group.currency);
}

/** The ids of the people sharing, in the order the form sent them. */
function sharingIds(split: ExpenseSplit): string[] {
  return split.mode === "equal"
    ? [...split.participantIds]
    : split.parts.map((part) => part.participantId);
}

/**
 * One ExpenseParticipant row per person sharing; `value` is null for equal,
 * `note` is null except in exact.
 */
function participantRows(expenseId: string, split: ExpenseSplit) {
  if (split.mode === "equal") {
    return split.participantIds.map((memberId) => ({
      expenseId,
      memberId,
      value: null,
      note: null,
    }));
  }
  if (split.mode === "exact") {
    return split.parts.map((part) => ({
      expenseId,
      memberId: part.participantId,
      value: part.value,
      note: part.note ?? null,
    }));
  }
  return split.parts.map((part) => ({
    expenseId,
    memberId: part.participantId,
    value: part.value,
    note: null,
  }));
}

/**
 * Checks that the payer and every person sharing are members of `groupId`
 * (ids come from the form and are untrusted) and returns their names by id,
 * for the activity snapshot. Only the people sharing are checked: a blank row's
 * member id is never looked up. Not a member -> VALIDATION on the field the
 * ids came from (participantIds for equal, the hidden splitMemberIds for
 * exact and shares), so another group's member looks the same as an id that
 * exists nowhere.
 */
async function checkMembers(
  tx: Prisma.TransactionClient,
  groupId: string,
  payerId: string,
  split: ExpenseSplit,
): Promise<Result<{ payerName: string; names: Map<string, string> }>> {
  const participantIds = sharingIds(split);
  const names = await findMemberNames(tx, groupId, [
    payerId,
    ...participantIds,
  ]);
  const payerName = names.get(payerId);
  const fields: Record<string, string> = {};
  if (payerName === undefined) {
    fields.payerId = "Choose a member of this group";
  }
  if (participantIds.some((id) => !names.has(id))) {
    fields[split.mode === "equal" ? "participantIds" : "splitMemberIds"] =
      "Choose only members of this group";
  }
  if (payerName === undefined || Object.keys(fields).length > 0) {
    return fail(appError("VALIDATION", "Invalid input", fields));
  }
  return ok({ payerName, names });
}

/**
 * Id -> name for the given ids (at most PARTICIPANTS_MAX + 1, bounded by the
 * schema) that are members of `groupId`; an id missing from the map is not a
 * member of this group. The names are the activity log's snapshot.
 */
async function findMemberNames(
  tx: Prisma.TransactionClient,
  groupId: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const found = await tx.member.findMany({
    where: { groupId, id: { in: [...new Set(ids)] } },
    select: { id: true, name: true },
  });
  return new Map(found.map((row) => [row.id, row.name]));
}

/**
 * Expenses of one group by date, newest first ("YYYY-MM-DD" text sorts by
 * date); on the same date, the last added first. Participants in member
 * order. Malformed id -> VALIDATION.
 */
export async function listExpenses(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Expense[]>> {
  const groupId = parseWith(idSchema, input);
  if (!groupId.ok) return groupId;

  try {
    const rows = await db.expense.findMany({
      where: { groupId: groupId.value },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        amount: true,
        description: true,
        date: true,
        splitMode: true,
        group: { select: { currency: true } },
        payer: { select: memberSelect },
        participants: {
          orderBy: [{ member: { createdAt: "asc" } }, { memberId: "asc" }],
          select: {
            value: true,
            note: true,
            member: { select: memberSelect },
          },
        },
      },
    });

    const expenses: Expense[] = [];
    for (const row of rows) {
      const currency = row.group.currency;
      if (!isCurrencyCode(currency)) {
        return fail(unsupportedCurrency(groupId.value, currency));
      }
      const split = storedSplit(row.splitMode, row.participants);
      if (!split) {
        return fail(
          unexpected(
            `stored split does not fit its mode (expense ${row.id})`,
            new Error(`Bad split: mode ${row.splitMode}`),
          ),
        );
      }
      expenses.push({
        id: row.id,
        description: row.description,
        date: row.date,
        amount: { amount: row.amount, currency },
        payer: { id: row.payer.id, name: row.payer.name },
        participants: row.participants.map(({ member }) => ({
          id: member.id,
          name: member.name,
        })),
        split,
      });
    }
    return ok(expenses);
  } catch (error) {
    return fail(unexpected("listExpenses failed", error));
  }
}

/**
 * The split as stored, or null when the row does not fit its mode: an
 * unknown mode, a value on an equal participant, a missing one on an
 * exact/shares participant, or a note outside exact. The schema never writes
 * such a row; the caller logs it as corrupt data. Amounts that do not add up
 * are left to the balance (toBalanceView), which checks them with the split
 * rules.
 */
function storedSplit(
  splitMode: string,
  participants: readonly {
    value: bigint | null;
    note: string | null;
    member: { id: string };
  }[],
): ExpenseSplit | null {
  if (!(SPLIT_MODES as readonly string[]).includes(splitMode)) return null;
  const mode = splitMode as SplitMode;
  if (mode !== "exact" && participants.some((p) => p.note !== null)) {
    return null;
  }
  if (mode === "equal") {
    if (participants.some((p) => p.value !== null)) return null;
    return {
      mode,
      participantIds: participants.map((p) => p.member.id),
    };
  }
  const parts: ExactPart[] = [];
  for (const { value, note, member } of participants) {
    if (value === null) return null;
    parts.push({ participantId: member.id, value, note });
  }
  if (mode === "exact") return { mode, parts };
  return {
    mode,
    parts: parts.map(({ participantId, value }) => ({ participantId, value })),
  };
}

const EXPENSE_NOT_FOUND = "Expense not found";
const EXPENSE_CHANGED = "This expense was changed since you opened it";

/**
 * Changes an expense of THIS group: amount, description, date, payer and
 * participants (replaced as a set). One transaction, like addExpense: the
 * currency read, the scoped expense lookup, the field checks, the membership
 * check, the writes and the expense.updated entry. The expense is loaded
 * before its fields are checked: its saved date may be kept even when it is
 * out of the date range, so a missing expense is NOT_FOUND even with invalid
 * fields. An expense of another group or a missing one
 * -> the same NOT_FOUND; nothing is changed. Payments already recorded are
 * not touched: the balance is recomputed from the new values. An edit based on
 * an older version of the expense (`basedOn`) -> CONFLICT, nothing changed,
 * and before any field error: what no longer fits may be the other change's
 * doing (a member removed since). Only an edit that is already saved (sent
 * again after its answer got lost) still succeeds. An edit that
 * changes nothing writes nothing (no empty log entry) and still succeeds. The
 * log entry says which parts changed, old and new (expenseChanges).
 */
export async function updateExpense(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  // Step 1: the two ids, to load the expense, and the version edited.
  const target = parseWith(updateExpenseTargetSchema, input);
  if (!target.ok) return target;
  const { groupId, expenseId, basedOn } = target.value;

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        const currency = await loadCurrency(tx, groupId);
        if (!currency.ok) return currency;

        // Scoped by groupId: another group's expense is not found here.
        const current = await tx.expense.findFirst({
          where: { id: expenseId, groupId },
          select: versionSelect,
        });
        if (!current) return fail(appError("NOT_FOUND", EXPENSE_NOT_FOUND));

        // Null for a stored split that does not fit its mode: no page can show
        // that expense, so there is no version to compare, and an edit
        // rewrites it.
        const currentSplit = storedSplit(
          current.splitMode,
          current.participants,
        );
        const currentVersion =
          currentSplit && expenseVersion({ ...current, split: currentSplit });
        const outdated = currentVersion !== null && basedOn !== currentVersion;
        const changed = () => fail(appError("CONFLICT", EXPENSE_CHANGED));

        const parsed = parseWith(
          updateExpenseSchema(currency.value, {
            now: new Date(),
            savedDate: current.date,
          }),
          input,
        );
        if (!parsed.ok) return outdated ? changed() : parsed;
        const { payerId, participantIds, amount, description, date, split } =
          parsed.value;

        const payer = await checkMembers(tx, groupId, payerId, split);
        if (!payer.ok) return outdated ? changed() : payer;

        const version = expenseVersion({
          payerId,
          amount: amount.amount,
          description,
          date,
          split,
        });
        if (version === currentVersion) return ok({ id: expenseId });
        if (outdated) return changed();

        // Scoped again on the write, so it can never touch another group.
        await tx.expense.updateMany({
          where: { id: expenseId, groupId },
          data: {
            payerId,
            amount: amount.amount,
            description,
            date,
            splitMode: split.mode,
          },
        });
        await tx.expenseParticipant.deleteMany({ where: { expenseId } });
        await tx.expenseParticipant.createMany({
          data: participantRows(expenseId, split),
        });
        await recordActivity(tx, groupId, {
          kind: "expense.updated",
          data: {
            description,
            amount: amount.amount.toString(),
            payer: payer.value.payerName,
            participantCount: participantIds.length,
            before: {
              description: current.description,
              amount: current.amount.toString(),
            },
            changes: expenseChanges(
              { ...current, split: currentSplit },
              { payerId, date, split },
              // Everyone in either version.
              new Map([
                [current.payer.id, current.payer.name],
                ...current.participants.map(({ member }): [string, string] => [
                  member.id,
                  member.name,
                ]),
                ...payer.value.names,
              ]),
            ),
          },
        });
        return ok({ id: expenseId });
      },
    );
  } catch (error) {
    return fail(unexpected("updateExpense failed", error));
  }
}

/**
 * Deletes an expense of THIS group and its participants, keeps a copy of it
 * (DeletedExpense, same id) for restoreExpense, and writes an expense.deleted
 * entry, in one transaction. The copy is written only after the counted
 * delete removed the row, so two deletes at once make one copy and the
 * second gets NOT_FOUND. Another group's expense or a missing one -> the same
 * NOT_FOUND; nothing is deleted. Copies past keeping are removed first
 * (purgeDeletedExpenses; a failure there is logged and ignored).
 */
export async function deleteExpense(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = parseWith(deleteExpenseSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId, expenseId } = parsed.value;
  const now = new Date();
  await purgeDeletedExpenses(db, now);

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        // Scoped by groupId: another group's expense is not found here.
        const current = await tx.expense.findFirst({
          where: { id: expenseId, groupId },
          select: {
            amount: true,
            description: true,
            date: true,
            splitMode: true,
            createdAt: true,
            payer: { select: memberSelect },
            participants: {
              orderBy: [{ member: { createdAt: "asc" } }, { memberId: "asc" }],
              select: {
                value: true,
                note: true,
                member: { select: memberSelect },
              },
            },
          },
        });
        if (!current) return fail(appError("NOT_FOUND", EXPENSE_NOT_FOUND));
        // A stored mode outside SPLIT_MODES is corrupt data: refused before
        // anything is deleted, since its copy could never be restored.
        if (!(SPLIT_MODES as readonly string[]).includes(current.splitMode)) {
          return fail(
            unexpected(
              `stored split mode is unknown (expense ${expenseId})`,
              new Error(`Bad split: mode ${current.splitMode}`),
            ),
          );
        }
        const splitMode = current.splitMode as SplitMode;

        // Participants first (FK Restrict). Then the scoped, counted delete:
        // a row deleted in between is NOT_FOUND, with no copy and no log
        // entry. Returning fail() commits the participant delete, but that is
        // a no-op then: whoever deleted the expense deleted its participants too.
        await tx.expenseParticipant.deleteMany({ where: { expenseId } });
        const { count } = await tx.expense.deleteMany({
          where: { id: expenseId, groupId },
        });
        if (count === 0) return fail(appError("NOT_FOUND", EXPENSE_NOT_FOUND));
        const copy: DeletedExpenseData = {
          description: current.description,
          amount: current.amount.toString(),
          date: current.date,
          splitMode,
          createdAt: current.createdAt.toISOString(),
          payer: current.payer,
          participants: current.participants.map(({ value, note, member }) => ({
            id: member.id,
            name: member.name,
            value: value === null ? null : value.toString(),
            note,
          })),
        };
        await tx.deletedExpense.create({
          data: {
            id: expenseId,
            groupId,
            data: JSON.stringify(copy),
            deletedAt: now,
          },
        });
        await recordActivity(tx, groupId, {
          kind: "expense.deleted",
          data: {
            description: current.description,
            amount: current.amount.toString(),
            payer: current.payer.name,
            participantCount: current.participants.length,
          },
        });
        return ok({ id: expenseId });
      },
    );
  } catch (error) {
    return fail(unexpected("deleteExpense failed", error));
  }
}

/** A deleted expense that can still be restored, for the Expenses tab's list. */
export type DeletedExpense = Readonly<{
  id: string;
  description: string | null;
  amount: Money;
  deletedAt: Date;
}>;

const RESTORE_GONE = `Can't restore: already restored, or deleted more than ${DELETED_KEEP_DAYS} days ago.`;

/**
 * Removes for good every expense copy that can no longer be restored, in all
 * groups (src/lib/retention.ts). Runs before deletes, restores and each group
 * page load, outside their transactions; a failure is logged and ignored, as
 * the next run tries again.
 */
export async function purgeDeletedExpenses(
  db: PrismaClient,
  now: Date,
): Promise<void> {
  try {
    await db.deletedExpense.deleteMany({
      where: { deletedAt: { lte: purgeCutoff(now) } },
    });
  } catch (error) {
    unexpected("purgeDeletedExpenses failed", error);
  }
}

/**
 * The group's deleted expenses that can still be restored, last deleted
 * first. Malformed id -> VALIDATION. A copy that does not parse is left out
 * (and logged): it could not be restored anyway.
 */
export async function listDeletedExpenses(
  db: PrismaClient,
  input: unknown,
): Promise<Result<DeletedExpense[]>> {
  const groupId = parseWith(idSchema, input);
  if (!groupId.ok) return groupId;
  const now = new Date();

  try {
    const rows = await db.deletedExpense.findMany({
      where: { groupId: groupId.value, deletedAt: { gt: purgeCutoff(now) } },
      orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        data: true,
        deletedAt: true,
        group: { select: { currency: true } },
      },
    });
    const list: DeletedExpense[] = [];
    for (const row of rows) {
      const currency = row.group.currency;
      if (!isCurrencyCode(currency)) {
        return fail(unsupportedCurrency(groupId.value, currency));
      }
      const copy = readCopy(row.id, row.data);
      if (!copy) continue;
      list.push({
        id: row.id,
        description: copy.description,
        amount: { amount: BigInt(copy.amount), currency },
        deletedAt: row.deletedAt,
      });
    }
    return ok(list);
  } catch (error) {
    return fail(unexpected("listDeletedExpenses failed", error));
  }
}

/** The parsed copy, or null (logged) when it does not fit its schema. */
function readCopy(id: string, data: string): DeletedExpenseData | null {
  try {
    const parsed = deletedExpenseDataSchema.safeParse(JSON.parse(data));
    if (parsed.success) return parsed.data;
    unexpected(`deleted expense copy does not parse (${id})`, parsed.error);
  } catch (error) {
    unexpected(`deleted expense copy is not JSON (${id})`, error);
  }
  return null;
}

/**
 * Puts a deleted expense of THIS group back from its copy: the same id, date,
 * split, notes and createdAt (its place in the list), and writes an
 * expense.restored entry with today's member names. One transaction, in this
 * order: every check (the copy exists in this group and can still be
 * restored, the payer and everyone sharing are still members), then the
 * counted delete of the copy, then the writes. Checks come first because a
 * returned fail() commits what ran before it, and a refused restore must keep
 * its copy. A missing copy (never deleted, already restored, or removed for
 * good), one past keeping, another group's, or one gone between the read and
 * its delete (another restore won) -> the same NOT_FOUND; a member removed
 * since -> CONFLICT naming them by the copy's names ("was removed": someone
 * added again later under the same name is a new member). The
 * date is not checked against Add expense's range: it was valid when saved.
 */
export async function restoreExpense(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = parseWith(restoreExpenseSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId, expenseId } = parsed.value;
  const now = new Date();
  await purgeDeletedExpenses(db, now);

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        const row = await tx.deletedExpense.findFirst({
          where: { id: expenseId, groupId },
          select: { data: true, deletedAt: true },
        });
        if (!row || !canRestore(row.deletedAt, now)) {
          return fail(appError("NOT_FOUND", RESTORE_GONE));
        }
        const copy = readCopy(expenseId, row.data);
        if (!copy) {
          return fail(
            appError("UNEXPECTED", "Something went wrong. Please try again."),
          );
        }

        const people = [copy.payer, ...copy.participants];
        const names = await findMemberNames(
          tx,
          groupId,
          people.map((person) => person.id),
        );
        const missing = [
          ...new Set(
            people
              .filter((person) => !names.has(person.id))
              .map((person) => person.name),
          ),
        ];
        if (missing.length > 0) {
          return fail(
            appError(
              "CONFLICT",
              `Can't restore: ${missing.join(", ")} ${
                missing.length === 1 ? "was" : "were"
              } removed from the group.`,
            ),
          );
        }

        const { count } = await tx.deletedExpense.deleteMany({
          where: { id: expenseId, groupId },
        });
        if (count === 0) {
          return fail(appError("NOT_FOUND", RESTORE_GONE));
        }
        await tx.expense.create({
          data: {
            id: expenseId,
            groupId,
            payerId: copy.payer.id,
            amount: BigInt(copy.amount),
            description: copy.description,
            date: copy.date,
            splitMode: copy.splitMode,
            createdAt: new Date(copy.createdAt),
          },
        });
        await tx.expenseParticipant.createMany({
          data: copy.participants.map((person) => ({
            expenseId,
            memberId: person.id,
            value: person.value === null ? null : BigInt(person.value),
            note: person.note,
          })),
        });
        await recordActivity(tx, groupId, {
          kind: "expense.restored",
          data: {
            description: copy.description,
            amount: copy.amount,
            payer: names.get(copy.payer.id) ?? copy.payer.name,
            participantCount: copy.participants.length,
          },
        });
        return ok({ id: expenseId });
      },
    );
  } catch (error) {
    return fail(unexpected("restoreExpense failed", error));
  }
}
