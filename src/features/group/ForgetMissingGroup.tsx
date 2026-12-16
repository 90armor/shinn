"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
  announceRecentGroupsChange,
  deviceStorage,
  forgetGroup,
  groupIdFromPath,
  updateRecentGroups,
} from "./recentGroups";

/**
 * On the 404 page: if this is a group page (the group was deleted or never
 * existed), drop it from "Recent groups on this device". Renders nothing.
 */
export function ForgetMissingGroup() {
  const pathname = usePathname();
  useEffect(() => {
    const id = groupIdFromPath(pathname);
    if (!id) return;
    updateRecentGroups(deviceStorage, (list) => forgetGroup(list, id));
    announceRecentGroupsChange(window);
  }, [pathname]);
  return null;
}
