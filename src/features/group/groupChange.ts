import type { Result } from "@/lib/result";

/**
 * Whether an open group page is out of date: the group's last change (from
 * getGroupsUpdatedAt) is not the one the page shows, or the group is gone. A
 * failed lookup is "no": re-rendering during a database error would replace
 * the page with the error page.
 */
export function groupChanged(
  lookup: Result<Record<string, Date>>,
  groupId: string,
  shownUpdatedAt: string,
): boolean {
  if (!lookup.ok) return false;
  return lookup.value[groupId]?.toISOString() !== shownUpdatedAt;
}
