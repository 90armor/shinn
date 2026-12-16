"use client";

import { useEffect } from "react";
import {
  announceRecentGroupsChange,
  deviceStorage,
  rememberGroup,
  updateRecentGroups,
} from "./recentGroups";

/** Adds this group to "Recent groups on this device" (renders nothing). */
export function RememberGroup({ id, name }: { id: string; name: string }) {
  useEffect(() => {
    updateRecentGroups(deviceStorage, (list) =>
      rememberGroup(list, { id, name }),
    );
    // The sidebar stays mounted across pages: tell it (storage fires only in other tabs).
    announceRecentGroupsChange(window);
  }, [id, name]);
  return null;
}
