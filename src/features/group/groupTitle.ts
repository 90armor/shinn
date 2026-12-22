import type { Result } from "@/lib/result";
import type { Group } from "./service";

/**
 * Tab title for /groups/[id], from the same `getGroup` result the page maps:
 * VALIDATION / NOT_FOUND show the 404, or the deleted group's page when it can
 * still be restored (`deleted`), anything else the error page.
 */
export function groupTitle(result: Result<Group>, deleted = false): string {
  if (result.ok) return result.value.name;
  if (deleted) return "Deleted group";
  if (result.error.code === "VALIDATION" || result.error.code === "NOT_FOUND") {
    return "Group not found";
  }
  return "Group";
}
