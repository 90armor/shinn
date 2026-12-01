"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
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
    if (id) updateRecentGroups(deviceStorage, (list) => forgetGroup(list, id));
  }, [pathname]);
  return null;
}
