import { recordActivity } from "@/features/activity/service";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";
import type { Money } from "@/lib/money";
import { fail, ok, type Result } from "@/lib/result";
import type { ExactPart, ExpenseSplit } from "@/lib/split";
import { idSchema, parseWith } from "@/lib/validation";
import {
  addExpenseGroupSchema,
  addExpenseSchema,
  deleteExpenseSchema,
  SPLIT_MODES,
  updateExpenseSchema,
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
 */
export async function addExpense(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const target = parseWith(addExpenseGroupSchema, input);
  if (!target.ok) return target;
  const { groupId } = target.value;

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

        const payer = await checkMembers(tx, groupId, payerId, split);
        if (!payer.ok) return payer;
        const payerName = payer.value;

        const expense = await tx.expense.create({
          data: {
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
 * (ids come from the form and are untrusted) and returns the payer's name for
 * the activity snapshot. Only the people sharing are checked: a blank row's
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
): Promise<Result<string>> {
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
  return ok(payerName);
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

/**
 * Same split: same mode and the same value (and, for exact, note) per person
 * (order ignored).
 */
function sameSplit(a: ExpenseSplit, b: ExpenseSplit): boolean {
  if (a.mode !== b.mode) return false;
  const valuesOf = (split: ExpenseSplit) =>
    new Map<string, string>(
      split.mode === "equal"
        ? split.participantIds.map((id) => [id, ""])
        : split.mode === "exact"
          ? split.parts.map((part) => [
              part.participantId,
              JSON.stringify([part.value.toString(), part.note ?? null]),
            ])
          : split.parts.map((part) => [
              part.participantId,
              part.value.toString(),
            ]),
    );
  const left = valuesOf(a);
  const right = valuesOf(b);
  return (
    left.size === right.size &&
    [...left].every(([id, value]) => right.has(id) && right.get(id) === value)
  );
}

const EXPENSE_NOT_FOUND = "Expense not found";

/**
 * Changes an expense of THIS group: amount, description, date, payer and
 * participants (replaced as a set). One transaction, like addExpense: the
 * currency read, the scoped expense lookup, the field checks, the membership
 * check, the writes and the expense.updated entry. The expense is loaded
 * before its fields are checked: its saved date may be kept even when it is
 * out of the date range, so a missing expense is NOT_FOUND even with invalid
 * fields. An expense of another group or a missing one
 * -> the same NOT_FOUND; nothing is changed. Payments already recorded are
 * not touched: the balance is recomputed from the new values. An edit that
 * changes nothing writes nothing (no empty log entry) and still succeeds. The
 * log entry has no date: a date-only edit reads like a payer or participant
 * edit (same description and amount).
 */
export async function updateExpense(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  // Step 1: the two ids only (same rule as delete), to load the expense.
  const target = parseWith(deleteExpenseSchema, input);
  if (!target.ok) return target;
  const { groupId, expenseId } = target.value;

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        const currency = await loadCurrency(tx, groupId);
        if (!currency.ok) return currency;

        // Scoped by groupId: another group's expense is not found here.
        const current = await tx.expense.findFirst({
          where: { id: expenseId, groupId },
          select: {
            payerId: true,
            amount: true,
            description: true,
            date: true,
            splitMode: true,
            participants: {
              select: {
                value: true,
                note: true,
                member: { select: { id: true } },
              },
            },
          },
        });
        if (!current) return fail(appError("NOT_FOUND", EXPENSE_NOT_FOUND));

        const parsed = parseWith(
          updateExpenseSchema(currency.value, {
            now: new Date(),
            savedDate: current.date,
          }),
          input,
        );
        if (!parsed.ok) return parsed;
        const { payerId, participantIds, amount, description, date, split } =
          parsed.value;

        const payer = await checkMembers(tx, groupId, payerId, split);
        if (!payer.ok) return payer;

        // A stored split that does not fit its mode never equals a new one,
        // so the edit rewrites it.
        const currentSplit = storedSplit(
          current.splitMode,
          current.participants,
        );
        const unchanged =
          current.payerId === payerId &&
          current.amount === amount.amount &&
          current.description === description &&
          current.date === date &&
          currentSplit !== null &&
          sameSplit(currentSplit, split);
        if (unchanged) return ok({ id: expenseId });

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
            payer: payer.value,
            participantCount: participantIds.length,
            before: {
              description: current.description,
              amount: current.amount.toString(),
            },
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
 * Deletes an expense of THIS group and its participants, and writes an
 * expense.deleted entry with a snapshot of it, in one transaction. Another
 * group's expense or a missing one -> the same NOT_FOUND; nothing is deleted.
 */
export async function deleteExpense(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = parseWith(deleteExpenseSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId, expenseId } = parsed.value;

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        // Scoped by groupId: another group's expense is not found here.
        const current = await tx.expense.findFirst({
          where: { id: expenseId, groupId },
          select: {
            amount: true,
            description: true,
            payer: { select: { name: true } },
            _count: { select: { participants: true } },
          },
        });
        if (!current) return fail(appError("NOT_FOUND", EXPENSE_NOT_FOUND));

        // Participants first (FK Restrict). Then the scoped, counted delete:
        // a row deleted in between is NOT_FOUND, with no log entry. Returning
        // fail() commits the participant delete, but that is a no-op then:
        // whoever deleted the expense deleted its participants too.
        await tx.expenseParticipant.deleteMany({ where: { expenseId } });
        const { count } = await tx.expense.deleteMany({
          where: { id: expenseId, groupId },
        });
        if (count === 0) return fail(appError("NOT_FOUND", EXPENSE_NOT_FOUND));
        await recordActivity(tx, groupId, {
          kind: "expense.deleted",
          data: {
            description: current.description,
            amount: current.amount.toString(),
            payer: current.payer.name,
            participantCount: current._count.participants,
          },
        });
        return ok({ id: expenseId });
      },
    );
  } catch (error) {
    return fail(unexpected("deleteExpense failed", error));
  }
}
