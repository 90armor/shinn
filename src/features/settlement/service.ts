import { recordActivity } from "@/features/activity/service";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { isCurrencyCode } from "@/lib/currency";
import type { Money } from "@/lib/money";
import { fail, ok, type Result } from "@/lib/result";
import { idSchema, parseWith } from "@/lib/validation";
import {
  addSettlementGroupSchema,
  addSettlementSchema,
  deleteSettlementSchema,
} from "./schema";

/**
 * A recorded payment, shaped for the balance (never the raw DB row): `fromId`
 * paid `toId` `amount`. Same fields as the balance lib's `Transfer`.
 */
export type Settlement = Readonly<{
  id: string;
  fromId: string;
  toId: string;
  amount: Money;
  /** When it was recorded, for the Payments list. */
  createdAt: Date;
}>;

const NOT_A_MEMBER = "Choose a member of this group";
const PAYMENT_CHANGED =
  "A payment between these two was already recorded or undone";

/** Newest first; the id breaks a tie. The page and the check must agree on it. */
const NEWEST_FIRST = [
  { createdAt: "desc" },
  { id: "desc" },
] satisfies Prisma.SettlementOrderByWithRelationInput[];

/** Logs the details on the server; the caller only ever sees a generic message. */
function unexpected(context: string, error: unknown): AppError {
  console.error(`[settlement] ${context}:`, error);
  return appError("UNEXPECTED", "Something went wrong. Please try again.");
}

function unsupportedCurrency(groupId: string, currency: string): AppError {
  return unexpected(
    `stored currency is not supported (group ${groupId})`,
    new Error(`Unsupported currency: ${currency}`),
  );
}

/**
 * Validates, then checks that both members belong to THIS group (the ids come
 * from hidden form fields and are untrusted), then inserts. One interactive
 * transaction, like addExpense, so the currency read, the membership check
 * and the insert see the same data. A member's groupId never changes, and a
 * member with a settlement can't be deleted (FK Restrict), so the check
 * cannot go stale. Same member, amount <= 0, above the cap or above the part
 * payment's line -> VALIDATION.
 * The page may be old: if the newest payment from this payer to this receiver
 * is not the one the page knew about (`lastPaymentId`), or that one was undone
 * and none is left, what the page shows as owed is out of date, or the same
 * money is recorded already -> CONFLICT, nothing inserted.
 */
export async function addSettlement(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const target = parseWith(addSettlementGroupSchema, input);
  if (!target.ok) return target;
  const { groupId } = target.value;

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        const group = await tx.group.findUnique({
          where: { id: groupId },
          select: { currency: true },
        });
        if (!group) return fail(appError("NOT_FOUND", "Group not found"));
        if (!isCurrencyCode(group.currency)) {
          return fail(unsupportedCurrency(groupId, group.currency));
        }

        const parsed = parseWith(addSettlementSchema(group.currency), input);
        if (!parsed.ok) return parsed;
        const { fromId, toId, amount, lastPaymentId } = parsed.value;

        // Scoped by groupId: a member of another group is not found here.
        // The names are the activity log's snapshot.
        const found = await tx.member.findMany({
          where: { groupId, id: { in: [fromId, toId] } },
          select: { id: true, name: true },
        });
        const names = new Map(found.map((row) => [row.id, row.name]));
        const fromName = names.get(fromId);
        const toName = names.get(toId);
        const fields: Record<string, string> = {};
        if (fromName === undefined) fields.fromId = NOT_A_MEMBER;
        if (toName === undefined) fields.toId = NOT_A_MEMBER;
        if (fromName === undefined || toName === undefined) {
          return fail(appError("VALIDATION", "Invalid input", fields));
        }

        const newest = await tx.settlement.findFirst({
          where: { groupId, fromId, toId },
          orderBy: NEWEST_FIRST,
          select: { id: true },
        });
        // "" on both sides: no payment then, and none now.
        if ((newest?.id ?? "") !== lastPaymentId) {
          return fail(appError("CONFLICT", PAYMENT_CHANGED));
        }

        const row = await tx.settlement.create({
          data: { groupId, fromId, toId, amount: amount.amount },
          select: { id: true },
        });
        await recordActivity(tx, groupId, {
          kind: "payment.recorded",
          data: {
            from: fromName,
            to: toName,
            amount: amount.amount.toString(),
          },
        });
        return ok({ id: row.id });
      },
    );
  } catch (error) {
    return fail(unexpected("addSettlement failed", error));
  }
}

/** Settlements of one group, newest first. Malformed id -> VALIDATION. */
export async function listSettlements(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Settlement[]>> {
  const groupId = parseWith(idSchema, input);
  if (!groupId.ok) return groupId;

  try {
    const rows = await db.settlement.findMany({
      where: { groupId: groupId.value },
      orderBy: NEWEST_FIRST,
      select: {
        id: true,
        fromId: true,
        toId: true,
        amount: true,
        createdAt: true,
        group: { select: { currency: true } },
      },
    });

    const settlements: Settlement[] = [];
    for (const row of rows) {
      const currency = row.group.currency;
      if (!isCurrencyCode(currency)) {
        return fail(unsupportedCurrency(groupId.value, currency));
      }
      settlements.push({
        id: row.id,
        fromId: row.fromId,
        toId: row.toId,
        amount: { amount: row.amount, currency },
        createdAt: row.createdAt,
      });
    }
    return ok(settlements);
  } catch (error) {
    return fail(unexpected("listSettlements failed", error));
  }
}

/**
 * Undo: deletes a payment of THIS group and writes a payment.undone entry
 * with who paid whom and how much, in one transaction. Another group's
 * payment or a missing one -> the same NOT_FOUND; nothing is deleted. The
 * balance is computed from what is left, so the line shows as owed again.
 */
export async function deleteSettlement(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = parseWith(deleteSettlementSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId, settlementId } = parsed.value;

  try {
    return await db.$transaction(
      async (tx): Promise<Result<{ id: string }>> => {
        // Scoped by groupId: another group's payment is not found here.
        const current = await tx.settlement.findFirst({
          where: { id: settlementId, groupId },
          select: {
            amount: true,
            from: { select: { name: true } },
            to: { select: { name: true } },
          },
        });
        if (!current) {
          return fail(appError("NOT_FOUND", "Payment not found"));
        }

        // Scoped and counted: a row undone in between is NOT_FOUND, never a
        // success (and no log entry) for a delete that did not happen.
        const { count } = await tx.settlement.deleteMany({
          where: { id: settlementId, groupId },
        });
        if (count === 0) {
          return fail(appError("NOT_FOUND", "Payment not found"));
        }
        await recordActivity(tx, groupId, {
          kind: "payment.undone",
          data: {
            from: current.from.name,
            to: current.to.name,
            amount: current.amount.toString(),
          },
        });
        return ok({ id: settlementId });
      },
    );
  } catch (error) {
    return fail(unexpected("deleteSettlement failed", error));
  }
}
