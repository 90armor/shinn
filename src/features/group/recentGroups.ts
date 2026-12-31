import { z } from "zod";
import { formatShortDate } from "@/lib/calendar";
import { toLocalIsoDate } from "@/lib/time";
import { idSchema } from "@/lib/validation";

/**
 * This device's groups (the sidebar and home page lists): device-only state, kept in the browser's
 * localStorage (docs/FEATURE_PATTERN.md; docs/decisions.md › Recent groups). For
 * someone signed in it is the working copy of their account's list
 * (account/accountSync.ts). Everything here is pure; the storage is passed in.
 */
export type RecentGroup = Readonly<{
  id: string;
  name: string;
  /**
   * When the group last changed (its newest activity entry), as an ISO
   * instant from the server. Missing until the server has said (older lists).
   */
  updatedAt?: string;
  /**
   * Who this device's user is in the group (docs/decisions/groups-members.md ›
   * Who are you): a member id, or null when they hid the question. Missing:
   * not answered. Sent to the server only for someone signed in, to keep it in
   * their account.
   */
  me?: string | null;
}>;

export const RECENT_GROUPS_KEY = "shinn.recentGroups";
/** How many groups this device remembers, as many as an account; the oldest opened goes first. */
export const RECENT_GROUPS_MAX = 500;
/** How many Home shows before "Show all N". */
export const GROUPS_SHOWN = 10;
/** How many the sidebar and the Menu show under Groups: the ones opened last. */
export const NAV_GROUPS_SHOWN = 3;
/** The most groups one overview request asks for: each loads its whole group. */
export const GROUPS_OVERVIEW_MAX = 10;

/** The parts of `Storage` used here, so tests can pass a fake. */
export type RecentGroupsStorage = Pick<Storage, "getItem" | "setItem">;

// Stored data can be anything (old versions, hand edits), so every entry is
// checked: the server's id rule (UUID v4), and a non-blank name. No length
// limit: the name is display text from the DB, and older groups can hold names
// longer than today's 60 (docs/DESIGN_SYSTEM.md › Rules).
const entrySchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1),
  // A bad time only loses the date, not the group: the next refresh sets it.
  updatedAt: z.iso.datetime().optional().catch(undefined),
  // A bad answer only asks again.
  me: idSchema.nullable().optional().catch(undefined),
});

/** The entry with only the keys that have a value, so lists compare cleanly. */
function entry({ id, name, updatedAt, me }: RecentGroup): RecentGroup {
  return {
    id,
    name,
    ...(updatedAt !== undefined && { updatedAt }),
    ...(me !== undefined && { me }),
  };
}

/** Stored JSON -> list. Bad JSON or a non-array is `[]`; bad and duplicate entries are dropped; at most RECENT_GROUPS_MAX. */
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
    const parsed = entrySchema.safeParse(item);
    if (!parsed.success || seen.has(parsed.data.id)) continue;
    seen.add(parsed.data.id);
    list.push(entry(parsed.data));
    if (list.length === RECENT_GROUPS_MAX) break;
  }
  return list;
}

/**
 * Puts the group first (with its current name), drops its old entry, keeps at
 * most RECENT_GROUPS_MAX (those opened last). `updatedAt` keeps the later of
 * the new and the stored time, so opening a group never moves its date back.
 * Who the user is in it (`me`) stays as stored: only setMe changes that.
 */
export function rememberGroup(
  list: readonly RecentGroup[],
  group: RecentGroup,
): RecentGroup[] {
  const old = list.find((g) => g.id === group.id);
  return [
    entry({
      ...group,
      updatedAt: later(old?.updatedAt, group.updatedAt),
      me: old?.me,
    }),
    ...list.filter((g) => g.id !== group.id),
  ].slice(0, RECENT_GROUPS_MAX);
}

/** The later of two ISO instants; either can be missing. */
function later(a: string | undefined, b: string | undefined) {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

/**
 * Sets each listed group's `updatedAt` from the server's answer (id -> ISO
 * instant), keeping the later time. Ids not in the answer are left as they are.
 */
export function withUpdatedAt(
  list: readonly RecentGroup[],
  times: Readonly<Record<string, string>>,
): RecentGroup[] {
  return list.map((g) =>
    Object.hasOwn(times, g.id)
      ? entry({ ...g, updatedAt: later(g.updatedAt, times[g.id]) })
      : g,
  );
}

/**
 * For display: last updated first. Groups with no time yet go last, in their
 * stored order (the sort is stable).
 */
export function byLastUpdated(list: readonly RecentGroup[]): RecentGroup[] {
  const time = (g: RecentGroup) =>
    g.updatedAt === undefined ? null : Date.parse(g.updatedAt);
  return [...list].sort((a, b) => {
    const ta = time(a);
    const tb = time(b);
    if (ta === null || tb === null)
      return (ta === null ? 1 : 0) - (tb === null ? 1 : 0);
    return tb - ta;
  });
}

/**
 * The rows Home shows: the first GROUPS_SHOWN, or all when expanded. One
 * hidden group is shown instead: "Show all N" would take the room of the row
 * it hides.
 */
export function shownGroups(
  list: readonly RecentGroup[],
  expanded: boolean,
): readonly RecentGroup[] {
  return expanded || list.length <= GROUPS_SHOWN + 1
    ? list
    : list.slice(0, GROUPS_SHOWN);
}

/**
 * The groups under the nav's Groups: the ones opened last. The open group is
 * the first of them, unless others were opened since in another tab; then it
 * takes the last place, so its mark never goes missing.
 */
export function navGroups(
  list: readonly RecentGroup[],
  currentId: string | null,
): readonly RecentGroup[] {
  const shown = list.slice(0, NAV_GROUPS_SHOWN);
  const current = list.find((g) => g.id === currentId);
  return current && !shown.includes(current)
    ? [...shown.slice(0, -1), current]
    : shown;
}

/**
 * Asks `fetchBatch` (the server) for at most GROUPS_OVERVIEW_MAX ids at a
 * time, in order, the next batch only after the last one ended. `onAnswer`
 * gets every id of the batch, undefined for one the server left out (deleted,
 * or its load failed), so an old value is replaced. A request that fails is
 * skipped. Once `isCurrent` is false (the page was left, a newer load started)
 * nothing more is asked and a late answer is dropped.
 */
export async function loadInBatches<T>(
  ids: readonly string[],
  fetchBatch: (ids: string[]) => Promise<Record<string, T>>,
  onAnswer: (answer: Record<string, T | undefined>) => void,
  isCurrent: () => boolean,
): Promise<void> {
  for (let start = 0; start < ids.length; start += GROUPS_OVERVIEW_MAX) {
    if (!isCurrent()) return;
    const batch = ids.slice(start, start + GROUPS_OVERVIEW_MAX);
    // The request itself failed: those rows keep what they show.
    const answer = await fetchBatch(batch).catch(() => null);
    if (answer && isCurrent()) {
      onAnswer(Object.fromEntries(batch.map((id) => [id, answer[id]])));
    }
  }
}

/**
 * When a group was last updated, in this device's time zone: the time
 * ("2:05 PM") if that is today, else the day ("Thu 17 Dec").
 */
export function formatUpdatedAt(updatedAt: string, now: Date): string {
  const then = new Date(updatedAt);
  if (toLocalIsoDate(then) !== toLocalIsoDate(now)) {
    return formatShortDate(toLocalIsoDate(then));
  }
  const hours = then.getHours();
  const minutes = String(then.getMinutes()).padStart(2, "0");
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}

/**
 * Who this device's user is in the group (undefined takes the answer back).
 * Changes only an entry that is there, and keeps its place and date.
 */
export function setMe(
  list: readonly RecentGroup[],
  id: string,
  me: string | null | undefined,
): RecentGroup[] {
  return list.map((g) => (g.id === id ? entry({ ...g, me }) : g));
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

/**
 * Asks `fetchTimes` (the server) when each stored group last changed and
 * saves the answer, then tells this tab's lists. Nothing is asked for an
 * empty list. A failed request leaves the stored dates as they are.
 */
export async function refreshUpdatedAt(
  getStorage: () => RecentGroupsStorage,
  fetchTimes: (ids: string[]) => Promise<Record<string, string>>,
  target: EventTarget,
): Promise<void> {
  const ids = parseRecentGroups(readRecentGroupsRaw(getStorage)).map(
    (g) => g.id,
  );
  if (ids.length === 0) return;
  let times: Record<string, string>;
  try {
    times = await fetchTimes(ids);
  } catch {
    return; // Offline or a server error: the lists keep the dates they have.
  }
  updateRecentGroups(getStorage, (list) => withUpdatedAt(list, times));
  announceRecentGroupsChange(target);
}
