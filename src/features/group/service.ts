import { activityRow, recordActivity } from "@/features/activity/service";
import type { PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { fail, ok, type Result } from "@/lib/result";
import { idSchema, parseWith } from "@/lib/validation";
import { createGroupSchema, renameGroupSchema } from "./schema";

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
 * Validates untrusted input, then inserts the group and its first activity
 * entry (group.created) in one nested create, so both are written or neither.
 * Never throws for expected failures.
 */
export async function createGroup(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Group>> {
  const parsed = parseWith(createGroupSchema, input);
  if (!parsed.ok) return parsed;

  try {
    const row = await db.group.create({
      data: {
        ...parsed.value,
        activities: {
          create: activityRow({
            kind: "group.created",
            data: { name: parsed.value.name },
          }),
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
