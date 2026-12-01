"use client";

import { useEffect } from "react";
import {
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
  }, [id, name]);
  return null;
}
