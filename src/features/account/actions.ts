"use server";

import { cookies } from "next/headers";
import type { RecentGroup } from "@/features/group/recentGroups";
import type { Result } from "@/lib/result";
import { getDb } from "@/server/db";
import { toDeviceGroups } from "./accountStatus";
import { SESSION_COOKIE } from "./cookies";
import {
  addAccountGroups,
  deleteAccount,
  listAccountGroups,
  setAccountGroupMe,
  signOut,
} from "./service";

// Thin: the service finds the person from the cookie's token and validates
// the rest. Nothing here refreshes a page: the lists are the browser's own.

const sessionToken = async () => (await cookies()).get(SESSION_COOKIE)?.value;

/** Adds to the signed-in person's list; the whole list after, or null. */
export async function addAccountGroupsAction(
  groups: unknown,
): Promise<RecentGroup[] | null> {
  const token = await sessionToken();
  const added = await addAccountGroups(getDb(), token, groups);
  if (!added.ok) return null;
  const list = await listAccountGroups(getDb(), token);
  return list.ok ? toDeviceGroups(list.value) : null;
}

/** True when the answer to "Who are you?" was saved. */
export async function setAccountGroupMeAction(
  groupId: unknown,
  me: unknown,
): Promise<boolean> {
  const token = await sessionToken();
  return (await setAccountGroupMe(getDb(), token, { groupId, me })).ok;
}

export async function signOutAction(): Promise<Result<null>> {
  const result = await signOut(getDb(), await sessionToken());
  if (result.ok) (await cookies()).delete(SESSION_COOKIE);
  return result;
}

export async function deleteAccountAction(): Promise<Result<null>> {
  const result = await deleteAccount(getDb(), await sessionToken());
  if (result.ok) (await cookies()).delete(SESSION_COOKIE);
  return result;
}
