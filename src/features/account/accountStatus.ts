import { z } from "zod";
import {
  parseRecentGroups,
  type RecentGroup,
  type RecentGroupsStorage,
} from "@/features/group/recentGroups";
import type { AccountGroup } from "./service";

/**
 * What this browser last heard about signing in: is it on here (Google's keys
 * are set), and who is signed in. Kept beside the groups list, so a page shows
 * the right thing at once instead of after a request; the server decides, the
 * session cookie being out of any script's reach. Pure, as recentGroups.ts.
 */
const statusSchema = z.object({
  enabled: z.boolean(),
  account: z
    .object({ name: z.string(), email: z.string().nullable() })
    .nullable(),
});
export type AccountStatus = Readonly<z.infer<typeof statusSchema>>;

export const ACCOUNT_KEY = "shinn.account";

/** Stored JSON -> status; undefined when there is none, or it is no status. */
export function parseAccountStatus(
  raw: string | null | undefined,
): AccountStatus | undefined {
  if (!raw) return undefined;
  try {
    return statusSchema.safeParse(JSON.parse(raw)).data;
  } catch {
    return undefined;
  }
}

/** The stored string, or null; storage can throw (readRecentGroupsRaw). */
export function readAccountRaw(
  getStorage: () => RecentGroupsStorage,
): string | null {
  try {
    return getStorage().getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function writeAccountStatus(
  getStorage: () => RecentGroupsStorage,
  { enabled, account }: AccountStatus,
): void {
  try {
    getStorage().setItem(ACCOUNT_KEY, JSON.stringify({ enabled, account }));
  } catch {
    // As with the list: the page works without it, as if signed out.
  }
}

/** /api/account's answer: the status, and the account's groups. */
const answerSchema = statusSchema.extend({
  groups: z.array(z.unknown()).default([]),
});

export type AccountAnswer = AccountStatus & { groups: RecentGroup[] };

/** Throws on anything else (an error page, an old deploy). */
export function parseAccountAnswer(data: unknown): AccountAnswer {
  const { groups, ...status } = answerSchema.parse(data);
  return { ...status, groups: parseRecentGroups(JSON.stringify(groups)) };
}

/** An account's groups as a device keeps them: the time as an ISO instant. */
export const toDeviceGroups = (
  groups: readonly AccountGroup[],
): RecentGroup[] =>
  groups.map(({ updatedAt, ...group }) => ({
    ...group,
    updatedAt: updatedAt.toISOString(),
  }));
