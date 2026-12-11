import { recordActivity } from "@/features/activity/service";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";
import type { Money } from "@/lib/money";
import { fail, ok, type Result } from "@/lib/result";
import { idSchema, parseWith } from "@/lib/validation";
import {
  addExpenseGroupSchema,
  addExpenseSchema,
  deleteExpenseSchema,
  updateExpenseSchema,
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
  participants: readonly ExpenseMember[];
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
        const { payerId, participantIds, amount, description, date } =
          parsed.value;

        const payer = await checkMembers(tx, groupId, payerId, participantIds);
        if (!payer.ok) return payer;
        const payerName = payer.value;

        const expense = await tx.expense.create({
          data: { groupId, payerId, amount: amount.amount, description, date },
          select: { id: true },
        });
        await tx.expenseParticipant.createMany({
          data: participantIds.map((memberId) => ({
            expenseId: expense.id,
            memberId,
          })),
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

/**
 * Checks that the payer and every participant are members of `groupId` (ids
 * come from the form and are untrusted) and returns the payer's name for the
 * activity snapshot. Not a member -> VALIDATION on the field, so another
 * group's member looks the same as an id that exists nowhere.
 */
async function checkMembers(
  tx: Prisma.TransactionClient,
  groupId: string,
  payerId: string,
  participantIds: readonly string[],
): Promise<Result<string>> {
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
    fields.participantIds = "Choose only members of this group";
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
        group: { select: { currency: true } },
        payer: { select: memberSelect },
        participants: {
          orderBy: [{ member: { createdAt: "asc" } }, { memberId: "asc" }],
          select: { member: { select: memberSelect } },
        },
      },
    });

    const expenses: Expense[] = [];
    for (const row of rows) {
      const currency = row.group.currency;
      if (!isCurrencyCode(currency)) {
        return fail(unsupportedCurrency(groupId.value, currency));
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
      });
    }
    return ok(expenses);
  } catch (error) {
    return fail(unexpected("listExpenses failed", error));
  }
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
            participants: { select: { memberId: true } },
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
        const { payerId, participantIds, amount, description, date } =
          parsed.value;

        const payer = await checkMembers(tx, groupId, payerId, participantIds);
        if (!payer.ok) return payer;

        const currentIds = new Set(current.participants.map((p) => p.memberId));
        const unchanged =
          current.payerId === payerId &&
          current.amount === amount.amount &&
          current.description === description &&
          current.date === date &&
          currentIds.size === participantIds.length &&
          participantIds.every((id) => currentIds.has(id));
        if (unchanged) return ok({ id: expenseId });

        // Scoped again on the write, so it can never touch another group.
        await tx.expense.updateMany({
          where: { id: expenseId, groupId },
          data: { payerId, amount: amount.amount, description, date },
        });
        await tx.expenseParticipant.deleteMany({ where: { expenseId } });
        await tx.expenseParticipant.createMany({
          data: participantIds.map((memberId) => ({ expenseId, memberId })),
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
