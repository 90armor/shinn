"use server";

import { getDb } from "@/server/db";
import { listOlderActivity, type ActivityPage } from "./service";

/**
 * Read only: the entries before `beforeId`, for Show older. The service
 * validates both ids; any failure is null, so the list says it could not load.
 */
export async function olderActivityAction(
  groupId: string,
  beforeId: string,
): Promise<ActivityPage | null> {
  const result = await listOlderActivity(getDb(), { groupId, beforeId });
  return result.ok ? result.value : null;
}
