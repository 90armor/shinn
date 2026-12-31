import { z } from "zod";
import { RECENT_GROUPS_MAX } from "@/features/group/recentGroups";
import { idSchema } from "@/lib/validation";

/**
 * How many groups an account remembers; past it, those opened longest ago go.
 * The same as a device, so either can hold the other's whole list.
 */
export const ACCOUNT_GROUPS_MAX = RECENT_GROUPS_MAX;

/**
 * What a session cookie can hold: 32 random bytes as base64url. Read with
 * safeParse, not parseWith: a malformed one is just "not signed in".
 */
export const sessionTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, "Invalid session");

/**
 * Who Google says signed in. Not typed by the person, but still bounded: the
 * account is found by `sub` alone, never by the email, which can change and
 * be given to someone else.
 */
export const googleProfileSchema = z.object({
  sub: z.string().min(1).max(255),
  name: z.string().trim().min(1).max(200).optional().catch(undefined),
  email: z.string().trim().min(1).max(320).optional().catch(undefined),
});

/**
 * Groups to put on an account's list, the one opened last first: a device's
 * whole list, so at most what a device keeps. `me` as in recentGroups.ts: a
 * member id, null (they hid the question) or missing (not answered).
 */
export const accountGroupsSchema = z
  .array(z.object({ id: idSchema, me: idSchema.nullable().optional() }))
  .max(RECENT_GROUPS_MAX);

/** A changed answer to "Who are you?" for one group; no `me` takes it back. */
export const accountMeSchema = z.object({
  groupId: idSchema,
  me: idSchema.nullable().optional(),
});
