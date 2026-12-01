import type { Result } from "@/lib/result";
import type { Group } from "./service";

/**
 * Tab title for /groups/[id], from the same `getGroup` result the page maps:
 * VALIDATION / NOT_FOUND show the 404, anything else the error page.
 */
export function groupTitle(result: Result<Group>): string {
  if (result.ok) return result.value.name;
  if (result.error.code === "VALIDATION" || result.error.code === "NOT_FOUND") {
    return "Group not found";
  }
  return "Group";
}
