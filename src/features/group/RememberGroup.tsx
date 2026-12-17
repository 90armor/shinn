"use client";

import { useEffect } from "react";
import {
  announceRecentGroupsChange,
  deviceStorage,
  rememberGroup,
  updateRecentGroups,
} from "./recentGroups";

/**
 * Adds this group to "Recent groups on this device" (renders nothing), with
 * when it last changed (ISO instant; none if it has no activity entry). The
 * page re-renders after each change (refresh()), so the date follows.
 */
export function RememberGroup({
  id,
  name,
  updatedAt,
}: {
  id: string;
  name: string;
  updatedAt?: string;
}) {
  useEffect(() => {
    updateRecentGroups(deviceStorage, (list) =>
      rememberGroup(list, { id, name, updatedAt }),
    );
    // The sidebar stays mounted across pages: tell it (storage fires only in other tabs).
    announceRecentGroupsChange(window);
  }, [id, name, updatedAt]);
  return null;
}
