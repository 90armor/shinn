"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";
import { leaveDialogFirst } from "@/components/backButton";
import { useToast } from "@/components/Toast";
import { restoreGroupAction } from "./actions";
import {
  announceRecentGroupsChange,
  deviceStorage,
  forgetGroup,
  rememberGroup,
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
  name,
  onLeft,
}: {
  groupId: string;
  name: string;
  /** The page is left; pass a stable function (a state setter's wrapper). */
  onLeft: () => void;
}) {
  const router = useRouter();
  const showToast = useToast();
  useEffect(() => {
    updateRecentGroups(deviceStorage, (list) => forgetGroup(list, groupId));
    announceRecentGroupsChange(window);
    // Edit group is still open, with a history entry of its own: off it first,
    // or the deleted group's page would stay one Back away.
    const goHome = () => router.replace("/");
    if (!leaveDialogFirst(goHome)) goHome();
    showToast("Group deleted", {
      // Just "Undo": the toast's text names what it undoes.
      label: "Undo",
      onAction: () =>
        startTransition(async () => {
          if (
            await restoreDeletedGroup(groupId, showToast, restoreGroupAction)
          ) {
            router.push(`/groups/${groupId}`);
            return;
          }
          // Not restored (no connection): the toast is gone, so the group's
          // row comes back as the way to try again from its page.
          updateRecentGroups(deviceStorage, (list) =>
            rememberGroup(list, { id: groupId, name }),
          );
          announceRecentGroupsChange(window);
        }),
    });
    // Next keeps the left page hidden and shows it again, state and all, when
    // the group is opened again (Undo, or its link): without this it would
    // still be "deleted" and go home once more.
    return onLeft;
  }, [groupId, name, router, showToast, onLeft]);
  return null;
}
