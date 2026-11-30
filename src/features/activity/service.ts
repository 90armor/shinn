import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { fail, ok, type Result } from "@/lib/result";
import { idSchema, parseWith } from "@/lib/validation";
import { activityEntrySchema, type ActivityEntry } from "./schema";

/** How many entries the group page shows (newest first). */
export const ACTIVITY_LIST_LIMIT = 20;

/** One log entry for the UI; `entry` is null when the stored row can't be read. */
export type Activity = Readonly<{
  id: string;
  createdAt: Date;
  entry: ActivityEntry | null;
}>;

/** Logs the details on the server; the caller only ever sees a generic message. */
function unexpected(context: string, error: unknown): AppError {
  console.error(`[activity] ${context}:`, error);
  return appError("UNEXPECTED", "Something went wrong. Please try again.");
}

/**
 * The stored columns for an entry: `kind` and the data as JSON. Used by
 * recordActivity and by nested creates (createGroup), so both store the same
 * shape. Entries are built by our own services from already validated input,
 * but are checked again here: a broken entry is a programmer bug, so this
 * throws, the caller's transaction rolls back and its catch returns
 * UNEXPECTED. Nothing unreadable is ever stored.
 */
export function activityRow(entry: ActivityEntry): {
  kind: string;
  data: string;
} {
  const checked = activityEntrySchema.parse(entry);
  return { kind: checked.kind, data: JSON.stringify(checked.data) };
}

/**
 * Writes one entry. Takes the caller's transaction client, never the root
 * client: the entry is written only if the change itself commits, and a
 * failed change leaves no entry behind. `groupId` comes from the caller's
 * already validated and scoped input.
 */
export async function recordActivity(
  tx: Prisma.TransactionClient,
  groupId: string,
  entry: ActivityEntry,
): Promise<void> {
  await tx.activity.create({
    data: { groupId, ...activityRow(entry) },
    select: { id: true },
  });
}

/** Parses a stored row; null (and a log line) when the app can't read it. */
function toEntry(row: {
  id: string;
  kind: string;
  data: string;
}): ActivityEntry | null {
  let data: unknown;
  try {
    data = JSON.parse(row.data);
  } catch (error) {
    console.error(`[activity] unreadable row ${row.id}:`, error);
    return null;
  }
  const parsed = activityEntrySchema.safeParse({ kind: row.kind, data });
  if (!parsed.success) {
    console.error(`[activity] unreadable row ${row.id}:`, parsed.error);
    return null;
  }
  return parsed.data;
}

/**
 * The latest ACTIVITY_LIST_LIMIT entries of one group, newest first (ties by
 * id, so the order is stable). A row that can't be read shows as a generic
 * line instead of failing the whole page. Malformed id -> VALIDATION; a
 * missing group has no rows, so it is an empty list (the page checks the
 * group itself first).
 */
export async function listActivity(
  db: PrismaClient,
  input: unknown,
): Promise<Result<Activity[]>> {
  const groupId = parseWith(idSchema, input);
  if (!groupId.ok) return groupId;

  try {
    const rows = await db.activity.findMany({
      where: { groupId: groupId.value },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: ACTIVITY_LIST_LIMIT,
      select: { id: true, kind: true, data: true, createdAt: true },
    });
    return ok(
      rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        entry: toEntry(row),
      })),
    );
  } catch (error) {
    return fail(unexpected("listActivity failed", error));
  }
}
