"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";
import { useToast } from "@/components/Toast";
import { restoreGroupAction } from "./actions";
import {
  announceRecentGroupsChange,
  deviceStorage,
  forgetGroup,
  updateRecentGroups,
} from "./recentGroups";
import { restoreDeletedGroup } from "./RestoreGroupButton";

/**
 * Mounted by EditGroupForm only after its group was deleted. Drops the group
 * from this device's groups lists, then goes home with router.replace, so
 * Back does not return to the deleted group's page, with a "Group deleted"
 * toast. The toast's Undo restores the group and opens it again (which puts
 * it back in the lists, RememberGroup); it is shown here, not by
 * EditGroupForm, because it needs the router. Renders nothing. A child
 * component, so useRouter (which needs the app router) is not called until
 * then, and EditGroupForm still server-renders in unit tests.
 */
export function LeaveDeletedGroup({
  groupId,
  onLeft,
}: {
  groupId: string;
  /** The page is left; pass a stable function (a state setter's wrapper). */
  onLeft: () => void;
}) {
  const router = useRouter();
  const showToast = useToast();
  useEffect(() => {
    updateRecentGroups(deviceStorage, (list) => forgetGroup(list, groupId));
    announceRecentGroupsChange(window);
    router.replace("/");
    showToast("Group deleted", {
      // Just "Undo": the toast's text names what it undoes.
      label: "Undo",
      onAction: () =>
        startTransition(async () => {
          if (await restoreDeletedGroup(groupId, showToast, restoreGroupAction))
            router.push(`/groups/${groupId}`);
        }),
    });
    // Next keeps the left page hidden and shows it again, state and all, when
    // the group is opened again (Undo, or its link): without this it would
    // still be "deleted" and go home once more.
    return onLeft;
  }, [groupId, router, showToast, onLeft]);
  return null;
}
