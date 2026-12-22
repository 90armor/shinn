"use client";

import { useTransition } from "react";
import { Button } from "@/components/Button";
import { UndoIcon } from "@/components/Icons";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { useToast, type ShowToast } from "@/components/Toast";
import { restoreGroupAction } from "./actions";
import {
  deleteGroupFormError,
  initialDeleteGroupFormState,
  readDeleteGroupForm,
  toDeleteGroupFormState,
} from "./formState";

/**
 * Restores a deleted group, then says how it went in a toast: "Group
 * restored", or the error ("Error: …", marked failed), as
 * restoreDeletedExpense does. Used by the deleted group's page and by the
 * "Group deleted" toast's Undo. True when it is back. The action is passed in
 * for unit tests.
 */
export async function restoreDeletedGroup(
  groupId: string,
  showToast: ShowToast,
  restore: typeof restoreGroupAction,
): Promise<boolean> {
  const formData = new FormData();
  formData.set("groupId", groupId);
  const state = await keepFormOnFailure(restore, (error, sent) =>
    toDeleteGroupFormState(error, readDeleteGroupForm(sent)),
  )(initialDeleteGroupFormState(groupId), formData);
  const error = deleteGroupFormError(state);
  if (error === undefined) showToast("Group restored");
  else showToast(`Error: ${error}`, "failed");
  return error === undefined;
}

/** Restore, on the deleted group's page: the group takes its place (refresh). */
export function RestoreGroupButton({ groupId }: { groupId: string }) {
  const showToast = useToast();
  const [pending, startRestore] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startRestore(async () => {
          await restoreDeletedGroup(groupId, showToast, restoreGroupAction);
        })
      }
    >
      <UndoIcon />
      {pending ? "Restoring…" : "Restore group"}
    </Button>
  );
}
