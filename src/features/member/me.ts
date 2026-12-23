import {
  parseRecentGroups,
  readRecentGroupsRaw,
  setMe,
  updateRecentGroups,
  type RecentGroupsStorage,
} from "@/features/group/recentGroups";

/** A member id, null (they hid the question), or undefined (not answered). */
export type Me = string | null | undefined;

/** Answers the storage did not keep, by group id: they last until a reload. */
export type UnsavedMe = Map<string, Me>;

function storedMe(getStorage: () => RecentGroupsStorage, groupId: string): Me {
  const list = parseRecentGroups(readRecentGroupsRaw(getStorage));
  return list.find((group) => group.id === groupId)?.me;
}

/** Who this device's user is in the group. An unsaved answer is the newer one, so it wins. */
export function readMe(
  getStorage: () => RecentGroupsStorage,
  unsaved: UnsavedMe,
  groupId: string,
): Me {
  return unsaved.has(groupId)
    ? unsaved.get(groupId)
    : storedMe(getStorage, groupId);
}

/**
 * Saves the answer on the group's entry in this device's list. It is read
 * back, because a write can fail without a word (blocked or full storage, or
 * no entry any more): then it is kept in `unsaved`, so a tap always works.
 */
export function saveMe(
  getStorage: () => RecentGroupsStorage,
  unsaved: UnsavedMe,
  groupId: string,
  me: Me,
): void {
  updateRecentGroups(getStorage, (list) => setMe(list, groupId, me));
  if (storedMe(getStorage, groupId) === me) unsaved.delete(groupId);
  else unsaved.set(groupId, me);
}
