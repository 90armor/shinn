import { useCallback, useSyncExternalStore } from "react";
import {
  announceRecentGroupsChange,
  deviceStorage,
  subscribeRecentGroups,
} from "@/features/group/recentGroups";
import { readMe, saveMe, type Me, type UnsavedMe } from "./me";

/** For this page load; the card and every Members row read the same one. */
const unsaved: UnsavedMe = new Map();

/** Module-level, so the reference is stable. */
const subscribe = (onChange: () => void) =>
  subscribeRecentGroups(window, onChange);

/**
 * Who this device's user is in the group, and the way to change it. Only the
 * browser knows, so the server render and hydration get "loading".
 */
export function useMe(
  groupId: string,
): [me: Me | "loading", save: (me: Me) => void] {
  const me = useSyncExternalStore<Me | "loading">(
    subscribe,
    () => readMe(deviceStorage, unsaved, groupId),
    () => "loading",
  );
  const save = useCallback(
    (next: Me) => {
      saveMe(deviceStorage, unsaved, groupId, next);
      announceRecentGroupsChange(window);
    },
    [groupId],
  );
  return [me, save];
}
