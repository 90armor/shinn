import { createHash, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { appError, type AppError } from "@/lib/appError";
import { fail, ok, type Result } from "@/lib/result";
import { parseWith } from "@/lib/validation";
import {
  ACCOUNT_GROUPS_MAX,
  accountGroupsSchema,
  accountMeSchema,
  googleProfileSchema,
  sessionTokenSchema,
} from "./schema";

/**
 * Optional accounts (docs/decisions/accounts.md). Every function here takes
 * the session token from the cookie and finds the person from it: no caller
 * ever says whose account to read or change.
 */

/** What the person sees about their own account. */
export type Account = Readonly<{ name: string; email: string | null }>;

/** A group on an account's list; `me` as in recentGroups.ts. */
export type AccountGroup = Readonly<{
  id: string;
  name: string;
  updatedAt: Date;
  me?: string | null;
}>;

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_MS = 90 * DAY_MS;

const sessionEnd = (now: Date) => new Date(now.getTime() + SESSION_MS);

const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/** Logs the details on the server; the caller only ever sees a generic message. */
function unexpected(context: string, error: unknown): AppError {
  console.error(`[account] ${context}:`, error);
  return appError("UNEXPECTED", "Something went wrong. Please try again.");
}

const signedOut = () => fail(appError("NOT_FOUND", "Not signed in"));

type Tx = Prisma.TransactionClient;

/** The session behind a cookie, or null: malformed, unknown and ended are the same. */
async function findSession(db: PrismaClient | Tx, token: unknown, now: Date) {
  const parsed = sessionTokenSchema.safeParse(token);
  if (!parsed.success) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashOf(parsed.data) },
    include: { user: true },
  });
  return session && session.expiresAt > now ? session : null;
}

/**
 * Signs in the person Google named: makes the account the first time, else
 * refreshes its name and email, and starts a session. The token goes into the
 * browser's cookie and is not stored. Sessions that ended are removed first.
 */
export async function signIn(
  db: PrismaClient,
  input: unknown,
): Promise<Result<{ token: string; expiresAt: Date }>> {
  const profile = parseWith(googleProfileSchema, input);
  if (!profile.ok) return profile;
  const { sub, email = null } = profile.value;
  const name = profile.value.name ?? email ?? "Google account";
  const now = new Date();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = sessionEnd(now);

  try {
    await db.$transaction(async (tx) => {
      await tx.session.deleteMany({ where: { expiresAt: { lte: now } } });
      const { id: userId } = await tx.user.upsert({
        where: { googleSub: sub },
        create: { googleSub: sub, name, email },
        update: { name, email },
      });
      await tx.session.create({
        data: { userId, tokenHash: hashOf(token), expiresAt },
      });
    });
    return ok({ token, expiresAt });
  } catch (error) {
    return fail(unexpected("signIn failed", error));
  }
}

/**
 * Who is signed in (NOT_FOUND: nobody). Using Shinn keeps a session alive:
 * once a day it starts its 90 days again, and `renewedUntil` tells the caller
 * to give the cookie the same new end.
 */
export async function getAccount(
  db: PrismaClient,
  token: unknown,
): Promise<Result<{ account: Account; renewedUntil: Date | null }>> {
  const now = new Date();
  try {
    const session = await findSession(db, token, now);
    if (!session) return signedOut();
    const { name, email } = session.user;

    let renewedUntil: Date | null = null;
    if (session.expiresAt.getTime() - now.getTime() <= SESSION_MS - DAY_MS) {
      const until = sessionEnd(now);
      // Counted, not `update`: another tab may be signing out right now.
      const { count } = await db.session.updateMany({
        where: { id: session.id },
        data: { expiresAt: until },
      });
      if (count === 0) return signedOut();
      renewedUntil = until;
    }
    return ok({ account: { name, email }, renewedUntil });
  } catch (error) {
    return fail(unexpected("getAccount failed", error));
  }
}

/** Ends this browser's session. With none it is already done, so a success. */
export async function signOut(
  db: PrismaClient,
  token: unknown,
): Promise<Result<null>> {
  const parsed = sessionTokenSchema.safeParse(token);
  if (!parsed.success) return ok(null);
  try {
    await db.session.deleteMany({ where: { tokenHash: hashOf(parsed.data) } });
    return ok(null);
  } catch (error) {
    return fail(unexpected("signOut failed", error));
  }
}

/**
 * Deletes the account for good: its list, every session (all browsers) and
 * the person. The groups stay: they belong to whoever has their link.
 */
export async function deleteAccount(
  db: PrismaClient,
  token: unknown,
): Promise<Result<null>> {
  try {
    return await db.$transaction(async (tx): Promise<Result<null>> => {
      const session = await findSession(tx, token, new Date());
      if (!session) return signedOut();
      const { userId } = session;
      await tx.userGroup.deleteMany({ where: { userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
      return ok(null);
    });
  } catch (error) {
    return fail(unexpected("deleteAccount failed", error));
  }
}

/** Looks up the members these answers name; the check it returns says whether one is in that group. */
async function membersNamed(
  tx: Tx,
  answers: readonly { groupId: string; me?: string | null }[],
): Promise<(groupId: string, me: string | null | undefined) => boolean> {
  const rows = await tx.member.findMany({
    where: { id: { in: answers.flatMap(({ me }) => me ?? []) } },
    select: { id: true, groupId: true },
  });
  const groupOf = new Map(rows.map(({ id, groupId }) => [id, groupId]));
  return (groupId, me) => !!me && groupOf.get(me) === groupId;
}

/**
 * Puts groups on the account's list, the one opened last first; those already
 * there stay, and move to that order. An answer to "Who are you?" fills in a
 * missing one (or one whose member was removed since) and never replaces one.
 * Ids with no group, and answers that are no member of their group, are left
 * out. Past ACCOUNT_GROUPS_MAX those opened longest ago go.
 */
export async function addAccountGroups(
  db: PrismaClient,
  token: unknown,
  input: unknown,
): Promise<Result<null>> {
  const parsed = parseWith(accountGroupsSchema, input);
  if (!parsed.ok) return parsed;
  const now = new Date();

  try {
    return await db.$transaction(async (tx): Promise<Result<null>> => {
      const session = await findSession(tx, token, now);
      if (!session) return signedOut();
      const { userId } = session;

      const groups = await tx.group.findMany({
        where: { id: { in: parsed.value.map(({ id }) => id) } },
        select: { id: true },
      });
      const known = new Set(groups.map(({ id }) => id));
      const stored = await tx.userGroup.findMany({
        where: { userId, groupId: { in: [...known] } },
      });
      const storedBy = new Map(stored.map((row) => [row.groupId, row]));
      const isMember = await membersNamed(tx, [
        ...stored,
        ...parsed.value.map(({ id, me }) => ({ groupId: id, me })),
      ]);

      const rows = new Map<string, Prisma.UserGroupCreateManyInput>();
      for (const [index, { id, me }] of parsed.value.entries()) {
        if (!known.has(id) || rows.has(id)) continue;
        const old = storedBy.get(id);
        const keepOld = old && (old.meHidden || isMember(id, old.me));
        rows.set(id, {
          userId,
          groupId: id,
          openedAt: new Date(now.getTime() - index),
          me: keepOld ? old.me : isMember(id, me) ? me : null,
          meHidden: keepOld ? old.meHidden : me === null,
        });
      }
      // Written anew, not updated one by one: each query is a trip to Turso.
      await tx.userGroup.deleteMany({
        where: { id: { in: stored.map(({ id }) => id) } },
      });
      await tx.userGroup.createMany({ data: [...rows.values()] });

      const overflow = await tx.userGroup.findMany({
        where: { userId },
        orderBy: [{ openedAt: "desc" }, { id: "asc" }],
        skip: ACCOUNT_GROUPS_MAX,
        select: { id: true },
      });
      await tx.userGroup.deleteMany({
        where: { id: { in: overflow.map(({ id }) => id) } },
      });
      return ok(null);
    });
  } catch (error) {
    return fail(unexpected("addAccountGroups failed", error));
  }
}

/**
 * Saves a changed answer to "Who are you?" for a group on the account's list:
 * unlike addAccountGroups it replaces the old one. A group not on the list and
 * a member who is not in that group are NOT_FOUND.
 */
export async function setAccountGroupMe(
  db: PrismaClient,
  token: unknown,
  input: unknown,
): Promise<Result<null>> {
  const parsed = parseWith(accountMeSchema, input);
  if (!parsed.ok) return parsed;
  const { groupId, me } = parsed.value;

  try {
    return await db.$transaction(async (tx): Promise<Result<null>> => {
      const session = await findSession(tx, token, new Date());
      if (!session) return signedOut();
      if (me && !(await membersNamed(tx, [{ groupId, me }]))(groupId, me)) {
        return fail(appError("NOT_FOUND", "Member not found"));
      }
      const { count } = await tx.userGroup.updateMany({
        where: { userId: session.userId, groupId },
        data: { me: me ?? null, meHidden: me === null },
      });
      return count === 0
        ? fail(appError("NOT_FOUND", "Group not found"))
        : ok(null);
    });
  } catch (error) {
    return fail(unexpected("setAccountGroupMe failed", error));
  }
}

/**
 * The account's list, the one opened last first, each with its name and when
 * it last changed (as getGroupsUpdatedAt says it). A deleted group is left
 * out while it can still be restored; one gone for good is dropped from the
 * list here. One transaction, so a group being restored is seen in one of the
 * two tables.
 */
export async function listAccountGroups(
  db: PrismaClient,
  token: unknown,
): Promise<Result<AccountGroup[]>> {
  try {
    return await db.$transaction(
      async (tx): Promise<Result<AccountGroup[]>> => {
        const session = await findSession(tx, token, new Date());
        if (!session) return signedOut();
        const rows = await tx.userGroup.findMany({
          where: { userId: session.userId },
          orderBy: [{ openedAt: "desc" }, { id: "asc" }],
        });
        const groups = await tx.group.findMany({
          where: { id: { in: rows.map(({ groupId }) => groupId) } },
          select: {
            id: true,
            name: true,
            createdAt: true,
            activities: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { createdAt: true },
            },
          },
        });
        const groupBy = new Map(groups.map((group) => [group.id, group]));

        const missing = rows.filter(({ groupId }) => !groupBy.has(groupId));
        if (missing.length > 0) {
          const copies = await tx.deletedGroup.findMany({
            where: { id: { in: missing.map(({ groupId }) => groupId) } },
            select: { id: true },
          });
          const restorable = new Set(copies.map(({ id }) => id));
          const gone = missing.filter(
            ({ groupId }) => !restorable.has(groupId),
          );
          await tx.userGroup.deleteMany({
            where: { id: { in: gone.map(({ id }) => id) } },
          });
        }

        const isMember = await membersNamed(tx, rows);
        return ok(
          rows.flatMap(({ groupId, me, meHidden }) => {
            const group = groupBy.get(groupId);
            if (!group) return [];
            return {
              id: group.id,
              name: group.name,
              updatedAt: group.activities[0]?.createdAt ?? group.createdAt,
              // Not one who was removed since: they are asked again.
              ...(isMember(groupId, me) ? { me } : meHidden && { me: null }),
            };
          }),
        );
      },
    );
  } catch (error) {
    return fail(unexpected("listAccountGroups failed", error));
  }
}
