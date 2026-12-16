"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  announceRecentGroupsChange,
  deviceStorage,
  forgetGroup,
  updateRecentGroups,
} from "./recentGroups";

/**
 * Mounted by EditGroupForm only after its group was deleted. Drops the group
 * from "Recent groups on this device", then goes home with router.replace, so
 * Back does not return to the deleted group's 404. Renders nothing. A child
 * component, so useRouter (which needs the app router) is not called until
 * then, and EditGroupForm still server-renders in unit tests.
 */
export function LeaveDeletedGroup({ groupId }: { groupId: string }) {
  const router = useRouter();
  useEffect(() => {
    updateRecentGroups(deviceStorage, (list) => forgetGroup(list, groupId));
    announceRecentGroupsChange(window);
    router.replace("/");
  }, [groupId, router]);
  return null;
}
