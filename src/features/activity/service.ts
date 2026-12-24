import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { fail, ok, type Result } from "@/lib/result";
import { idSchema, parseWith } from "@/lib/validation";
import { ACTIVITY_LIST_LIMIT } from "./activityView";
import {
  activityEntrySchema,
  olderActivitySchema,
  type ActivityEntry,
} from "./schema";

/** One log entry for the UI; `entry` is null when the stored row can't be read. */
export type Activity = Readonly<{
  id: string;
  createdAt: Date;
  entry: ActivityEntry | null;
}>;

/** Up to ACTIVITY_LIST_LIMIT entries, newest first. */
export type ActivityPage = Readonly<{
  activities: readonly Activity[];
  /** Whether the group has entries older than these. */
  hasOlder: boolean;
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
): Promise<Result<ActivityPage>> {
  const groupId = parseWith(idSchema, input);
  if (!groupId.ok) return groupId;

  try {
    return ok(await readPage(db, { groupId: groupId.value }));
  } catch (error) {
    return fail(unexpected("listActivity failed", error));
  }
}

/** One page of the rows `where` selects; one row more is read to know hasOlder. */
async function readPage(
  db: PrismaClient,
  where: Prisma.ActivityWhereInput,
): Promise<ActivityPage> {
  const rows = await db.activity.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ACTIVITY_LIST_LIMIT + 1,
    select: { id: true, kind: true, data: true, createdAt: true },
  });
  return {
    activities: rows.slice(0, ACTIVITY_LIST_LIMIT).map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      entry: toEntry(row),
    })),
    hasOlder: rows.length > ACTIVITY_LIST_LIMIT,
  };
}

/**
 * The page of entries just before `beforeId` (the last one shown), in the
 * same order. Entries are never changed or removed while their group exists,
 * so pages neither overlap nor skip. `beforeId` in another group or missing
 * -> the same NOT_FOUND.
 */
export async function listOlderActivity(
  db: PrismaClient,
  input: unknown,
): Promise<Result<ActivityPage>> {
  const parsed = parseWith(olderActivitySchema, input);
  if (!parsed.ok) return parsed;
  const { groupId, beforeId } = parsed.value;

  try {
    // Scoped by groupId: another group's entry is not found here.
    const before = await db.activity.findFirst({
      where: { id: beforeId, groupId },
      select: { id: true, createdAt: true },
    });
    if (!before) return fail(appError("NOT_FOUND", "Activity not found"));
    return ok(
      await readPage(db, {
        groupId,
        OR: [
          { createdAt: { lt: before.createdAt } },
          { createdAt: before.createdAt, id: { lt: before.id } },
        ],
      }),
    );
  } catch (error) {
    return fail(unexpected("listOlderActivity failed", error));
  }
}
