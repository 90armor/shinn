import { z } from "zod";
import { idSchema } from "@/lib/validation";

/**
 * "Recent groups on this device": device-only state, kept in the browser's
 * localStorage, never in the DB (docs/FEATURE_PATTERN.md; docs/decisions.md ›
 * Recent groups). Everything here is pure; the storage is passed in.
 */
export type RecentGroup = Readonly<{ id: string; name: string }>;

export const RECENT_GROUPS_KEY = "shinn.recentGroups";
export const RECENT_GROUPS_MAX = 10;

/** The parts of `Storage` used here, so tests can pass a fake. */
export type RecentGroupsStorage = Pick<Storage, "getItem" | "setItem">;

// Stored data can be anything (old versions, hand edits), so every entry is
// checked: the server's id rule (UUID v4), and a non-blank name. No length
// limit: the name is display text from the DB, and older groups can hold names
// longer than today's 60 (docs/DESIGN_SYSTEM.md › Rules).
const entrySchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1),
});

/** Stored JSON -> list. Bad JSON or a non-array is `[]`; bad and duplicate entries are dropped; at most 10. */
export function parseRecentGroups(raw: string | null): RecentGroup[] {
  if (raw === null) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];

  const list: RecentGroup[] = [];
  const seen = new Set<string>();
  for (const item of data) {
    const entry = entrySchema.safeParse(item);
    if (!entry.success || seen.has(entry.data.id)) continue;
    seen.add(entry.data.id);
    list.push({ id: entry.data.id, name: entry.data.name });
    if (list.length === RECENT_GROUPS_MAX) break;
  }
  return list;
}

/** Puts the group first (with its current name), drops its old entry, keeps at most 10. */
export function rememberGroup(
  list: readonly RecentGroup[],
  group: RecentGroup,
): RecentGroup[] {
  return [
    { id: group.id, name: group.name },
    ...list.filter((g) => g.id !== group.id),
  ].slice(0, RECENT_GROUPS_MAX);
}

export function forgetGroup(
  list: readonly RecentGroup[],
  id: string,
): RecentGroup[] {
  return list.filter((g) => g.id !== id);
}

/**
 * The stored string, or null when there is none. Getting localStorage can
 * throw (blocked site data), and so can reading it, hence the getter.
 */
export function readRecentGroupsRaw(
  getStorage: () => RecentGroupsStorage,
): string | null {
  try {
    return getStorage().getItem(RECENT_GROUPS_KEY);
  } catch {
    return null;
  }
}

/** Read, change, write back. A storage that throws (private mode, quota) leaves things as they were. */
export function updateRecentGroups(
  getStorage: () => RecentGroupsStorage,
  change: (list: RecentGroup[]) => RecentGroup[],
): void {
  try {
    const storage = getStorage();
    const list = parseRecentGroups(storage.getItem(RECENT_GROUPS_KEY));
    storage.setItem(RECENT_GROUPS_KEY, JSON.stringify(change(list)));
  } catch {
    // Recent groups are a convenience; the page works without them.
  }
}

const GROUP_PATH = /^\/groups\/([^/]+)\/?$/;

/** The group id in a `/groups/<uuid v4>` path, else null (e.g. `/groups/new`). */
export function groupIdFromPath(pathname: string | null): string | null {
  const match = pathname?.match(GROUP_PATH);
  if (!match) return null;
  const id = idSchema.safeParse(match[1]);
  return id.success ? id.data : null;
}

/** The browser's localStorage; a getter, since even reaching it can throw. */
export const deviceStorage = (): RecentGroupsStorage => window.localStorage;

/** Fired on the window when this tab changes the list (`storage` fires only in other tabs). */
export const RECENT_GROUPS_EVENT = "shinn:recent-groups";

/** Calls `onChange` when the list changes, in another tab or this one; returns the unsubscribe. */
export function subscribeRecentGroups(
  target: EventTarget,
  onChange: () => void,
): () => void {
  target.addEventListener("storage", onChange);
  target.addEventListener(RECENT_GROUPS_EVENT, onChange);
  return () => {
    target.removeEventListener("storage", onChange);
    target.removeEventListener(RECENT_GROUPS_EVENT, onChange);
  };
}

/** Tells this tab's lists (sidebar, home page) that the stored list changed. */
export function announceRecentGroupsChange(target: EventTarget): void {
  target.dispatchEvent(new Event(RECENT_GROUPS_EVENT));
}
