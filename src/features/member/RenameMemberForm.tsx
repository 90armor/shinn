"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { Modal } from "@/components/Modal";
import { fieldError } from "@/lib/formState";
import { MEMBER_NAME_MAX_LENGTH } from "@/lib/limits";
import { removeMemberAction, renameMemberAction } from "./actions";
import {
  initialRemoveMemberFormState,
  initialRenameMemberFormState,
  removeMemberFormError,
  renameMemberFormError,
  type RemoveMemberFormState,
  type RenameMemberFormState,
} from "./formState";

type Props = { groupId: string; memberId: string; memberName: string };

type View = "rename" | "remove";

const ALERT =
  "rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger";

/**
 * A member row's one "Rename" text button and its Modal, which also holds
 * Remove, so the row has no Remove button of its own. Two views, so no Modal
 * ever opens inside another: "rename" (the name field, Remove… and Save) and
 * "remove" (a confirmation; Back returns to rename). Opening always starts
 * on "rename". Save: success closes the Modal and the page refreshes; an
 * error keeps it open. Remove: success removes the row (refresh), unmounting
 * this; an error keeps the confirmation open. Same seen/dismissed pattern as
 * EditGroupForm. MembersSection keys rows by member id, so this state stays
 * with its row.
 */
export function RenameMemberForm({ groupId, memberId, memberName }: Props) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("rename");
  // Bumped on every open: the <form> remounts, so a name typed but never
  // submitted is dropped (the <dialog> stays mounted while closed) and the
  // field starts again from the saved name.
  const [opened, setOpened] = useState(0);
  const renameFormId = useId();
  const removeFormId = useId();
  const [renameState, renameAction, renamePending] = useActionState(
    renameMemberAction,
    initialRenameMemberFormState(groupId, memberId, memberName),
  );
  const [removeState, removeAction, removePending] = useActionState(
    removeMemberAction,
    initialRemoveMemberFormState(groupId, memberId),
  );

  // A finished submit is the only source of a new state object (see
  // AddMemberForm): no error -> close, error -> (re)open on the view that
  // shows it (Back is disabled while a remove is pending).
  const [seenRename, setSeenRename] = useState(renameState);
  if (renameState !== seenRename) {
    setSeenRename(renameState);
    setOpen(renameState.error !== null);
    if (renameState.error !== null) setView("rename");
  }
  const [seenRemove, setSeenRemove] = useState(removeState);
  if (removeState !== seenRemove) {
    setSeenRemove(removeState);
    setOpen(removeState.error !== null);
    if (removeState.error !== null) setView("remove");
  }
  // The states the user closed the Modal on keep their errors hidden on reopen.
  const [dismissedRename, setDismissedRename] =
    useState<RenameMemberFormState | null>(null);
  const [dismissedRemove, setDismissedRemove] =
    useState<RemoveMemberFormState | null>(null);
  const showRenameErrors = renameState !== dismissedRename;
  const renameError = showRenameErrors
    ? renameMemberFormError(renameState)
    : undefined;
  const removeError =
    removeState !== dismissedRemove
      ? removeMemberFormError(removeState)
      : undefined;

  return (
    <>
      {/* A text button: the row's only action, so it stays quiet. */}
      <Button
        variant="ghost"
        className="px-2"
        aria-label={`Rename ${memberName}`}
        onClick={() => {
          setView("rename");
          setOpened((count) => count + 1);
          setOpen(true);
        }}
      >
        Rename
      </Button>
      {/* Generic titles: Modal's heading has no break-words, so the possibly
          long name goes in the body instead. */}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissedRename(renameState);
          setDismissedRemove(removeState);
        }}
        title={view === "rename" ? "Rename member" : "Remove member?"}
        actions={
          // Outside the <form>s (Modal footer), so tied to them with form={id}.
          // The secondary button (Remove… / Back) keeps one key, so the same
          // node stays focused when a keyboard user switches views; the main
          // buttons get their own, so the teal Save never turns into the red
          // Remove member with a colour transition.
          view === "rename" ? (
            <>
              <Button
                key="switch-view"
                variant="secondary"
                onClick={() => setView("remove")}
              >
                Remove…
              </Button>
              <Button
                key="save"
                type="submit"
                form={renameFormId}
                disabled={renamePending}
              >
                {renamePending ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <>
              <Button
                key="switch-view"
                variant="secondary"
                disabled={removePending}
                onClick={() => setView("rename")}
              >
                Back
              </Button>
              <Button
                key="remove"
                type="submit"
                form={removeFormId}
                variant="danger"
                disabled={removePending}
              >
                {removePending ? "Removing…" : "Remove member"}
              </Button>
            </>
          )
        }
      >
        {view === "rename" ? (
          <form
            key={opened}
            id={renameFormId}
            action={renameAction}
            className="flex flex-col gap-4"
          >
            {renameError && (
              <p role="alert" className={ALERT}>
                Error: {renameError}
              </p>
            )}
            <input type="hidden" name="groupId" value={groupId} />
            <input type="hidden" name="memberId" value={memberId} />
            <Input
              label="Member name"
              name="name"
              autoComplete="off"
              hint={`Up to ${MEMBER_NAME_MAX_LENGTH} characters`}
              defaultValue={
                // While a failed save is on screen: what the user typed.
                // Otherwise: the name as saved now, from props refreshed by
                // the server (another tab may have renamed the member).
                renameState.error && showRenameErrors
                  ? renameState.values.name
                  : memberName
              }
              error={
                showRenameErrors ? fieldError(renameState, "name") : undefined
              }
            />
          </form>
        ) : (
          <form
            id={removeFormId}
            action={removeAction}
            className="flex flex-col gap-4"
          >
            {removeError && (
              <p role="alert" className={ALERT}>
                Error: {removeError}
              </p>
            )}
            <p className="break-words text-muted">
              {memberName} will be removed from this group.
            </p>
            <input type="hidden" name="groupId" value={groupId} />
            <input type="hidden" name="memberId" value={memberId} />
          </form>
        )}
      </Modal>
    </>
  );
}
