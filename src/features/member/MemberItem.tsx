"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { ArrowLeftIcon, ChevronRightIcon, TrashIcon } from "@/components/Icons";
import { Input } from "@/components/Input";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { useToastOnSuccess } from "@/components/Toast";
import { fieldError } from "@/lib/formState";
import { MEMBER_NAME_MAX_LENGTH } from "@/lib/limits";
import { removeMemberAction, renameMemberAction } from "./actions";
import {
  initialRemoveMemberFormState,
  initialRenameMemberFormState,
  readRemoveMemberForm,
  readRenameMemberForm,
  removeMemberFormError,
  renameMemberFormError,
  toRemoveMemberFormState,
  toRenameMemberFormState,
  type RemoveMemberFormState,
  type RenameMemberFormState,
} from "./formState";

type Props = {
  groupId: string;
  memberId: string;
  memberName: string;
  /** The row's content (initials, name, count, net); the button wraps it. */
  children: ReactNode;
};

type View = "edit" | "remove";

const ALERT =
  "rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger";

/**
 * One Members tab row and its "Edit member" Modal. The row is one button:
 * the content MembersSection gives (initials, name, "In N of M expenses",
 * the net) and a chevron, like an Expenses list row. The Modal has two views,
 * so no Modal ever opens inside another: "edit" (the name field, Remove… and
 * Save) and "remove" (a confirmation; Back returns to edit). Opening always
 * starts on "edit". Save: success closes the Modal and the page refreshes; an
 * error keeps it open. Remove: success removes the row (refresh), unmounting
 * this; an error keeps the confirmation open. Same seen/dismissed pattern as
 * EditGroupForm. MembersSection keys rows by member id, so this state stays
 * with its row.
 */
export function MemberItem({ groupId, memberId, memberName, children }: Props) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("edit");
  // Bumped on every open: the <form> remounts, so a name typed but never
  // submitted is dropped (the <dialog> stays mounted while closed) and the
  // field starts again from the saved name.
  const [opened, setOpened] = useState(0);
  const renameFormId = useId();
  const removeFormId = useId();
  const [renameState, renameAction, renamePending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(renameMemberAction, (error, formData) =>
        toRenameMemberFormState(error, readRenameMemberForm(formData)),
      ),
      "Member renamed",
    ),
    initialRenameMemberFormState(groupId, memberId, memberName),
  );
  const [removeState, removeAction, removePending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(removeMemberAction, (error, formData) =>
        toRemoveMemberFormState(error, readRemoveMemberForm(formData)),
      ),
      "Member removed",
    ),
    initialRemoveMemberFormState(groupId, memberId),
  );

  // A finished submit is the only source of a new state object (see
  // AddMemberForm): no error -> close, error -> (re)open on the view that
  // shows it (Back is disabled while a remove is pending).
  const [seenRename, setSeenRename] = useState(renameState);
  if (renameState !== seenRename) {
    setSeenRename(renameState);
    setOpen(renameState.error !== null);
    if (renameState.error !== null) setView("edit");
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
      {/* The row's text is its accessible name, starting with the member's
          name (WCAG 2.5.3 Label in Name), so "click Aung" works with voice
          control too. */}
      <button
        type="button"
        className="flex w-full min-h-14 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        onClick={() => {
          setView("edit");
          setOpened((count) => count + 1);
          setOpen(true);
        }}
      >
        {children}
        <span className="shrink-0 text-muted">
          <ChevronRightIcon />
        </span>
      </button>
      {/* Generic titles: Modal's heading has no break-words, so the possibly
          long name goes in the body instead. */}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissedRename(renameState);
          setDismissedRemove(removeState);
        }}
        title={view === "edit" ? "Edit member" : "Remove member?"}
        actions={
          // Outside the <form>s (Modal footer), so tied to them with form={id}.
          // The first button (red Remove… / grey Back) keeps one key, so the same
          // node stays focused when a keyboard user switches views; the main
          // buttons get their own, so the primary Save never turns into the red
          // Remove member with a colour transition.
          view === "edit" ? (
            <>
              <Button
                key="switch-view"
                variant="danger-soft"
                className="sm:mr-auto"
                onClick={() => setView("remove")}
              >
                <TrashIcon />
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
                onClick={() => setView("edit")}
              >
                <ArrowLeftIcon />
                Back
              </Button>
              <Button
                key="remove"
                type="submit"
                form={removeFormId}
                variant="danger"
                disabled={removePending}
              >
                <TrashIcon />
                {removePending ? "Removing…" : "Remove member"}
              </Button>
            </>
          )
        }
      >
        {view === "edit" ? (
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
