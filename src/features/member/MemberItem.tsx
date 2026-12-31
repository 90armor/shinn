"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { ChevronRightIcon, PencilIcon, TrashIcon } from "@/components/Icons";
import { Input } from "@/components/Input";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { useRepeatTap } from "@/components/repeatTap";
import { useToastOnSuccess } from "@/components/Toast";
import { fieldError } from "@/lib/formState";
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
import { MemberDetail, type MemberDetailProps } from "./MemberDetail";
import { useMe } from "./useMe";

type Props = {
  groupId: string;
  memberId: string;
  memberName: string;
  /** The row's content (initials, name, count, net); the button wraps it. */
  children: ReactNode;
  /** Why the net is what it is; none (nothing to explain yet): opens on edit. */
  detail?: Omit<MemberDetailProps, "memberId" | "action">;
};

type View = "detail" | "edit" | "remove";

const ALERT =
  "rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger";

/**
 * One Members tab row and its Modal. The row is one button: the content
 * MembersSection gives (initials, name, "In N of M expenses", the net) and a
 * chevron, like an Expenses list row. The Modal has three views, so no Modal
 * ever opens inside another: "detail" (MemberDetail: why they owe; This is me
 * / Not me, for the YouCard; Remove… and Rename), "edit" (the name field,
 * Remove… and Save) and "remove" (a confirmation; Cancel returns to the view it
 * came from). Opening starts on
 * "detail", or on "edit" when there is no `detail`. Until the first open it
 * holds the edit view, so no name or amount is hidden in every row; closed on
 * the confirmation, it keeps that. Save: success closes the
 * Modal and the page refreshes; an error keeps it open. Remove: success
 * removes the row (refresh), unmounting this; an error keeps the confirmation
 * open. Same seen/dismissed pattern as EditGroupForm. MembersSection keys rows
 * by member id, so this state stays with its row.
 */
export function MemberItem({
  groupId,
  memberId,
  memberName,
  children,
  detail,
}: Props) {
  const [me, saveMe] = useMe(groupId);
  const isMe = me === memberId;
  // This is me can appear under the finger that opened the row, and turns
  // into Not me under the one that pressed it.
  const isRepeatTap = useRepeatTap();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("edit");
  // Where the remove view's Cancel goes.
  const [removeFrom, setRemoveFrom] = useState<"detail" | "edit">("edit");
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
  // shows it (Cancel is disabled while a remove is pending).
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
          setView(detail ? "detail" : "edit");
          setOpened((count) => count + 1);
          setOpen(true);
        }}
      >
        {children}
        <span className="shrink-0 text-muted">
          <ChevronRightIcon />
        </span>
      </button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          // The card closes as it is; opening sets the view.
          if (view !== "remove") setView("edit");
          setDismissedRename(renameState);
          setDismissedRemove(removeState);
        }}
        title={
          view === "detail"
            ? isMe
              ? `${memberName} (you)`
              : memberName
            : view === "edit"
              ? "Edit member"
              : "Remove member?"
        }
        confirm={view === "remove"}
        pullUp={view === "detail"}
        actions={
          // Outside the <form>s (Modal footer), so tied to them with form={id}.
          // The first button (red Remove… / grey Cancel) keeps one key, so the same
          // node stays focused when a keyboard user switches views; the main
          // buttons get their own, so the primary Save never turns into the red
          // Remove member with a colour transition.
          view === "detail" ? (
            <>
              <Button
                key="switch-view"
                variant="danger-soft"
                className="sm:mr-auto"
                onClick={() => {
                  setRemoveFrom("detail");
                  setView("remove");
                }}
              >
                <TrashIcon />
                Remove…
              </Button>
              <Button
                key="edit"
                variant="secondary"
                onClick={() => setView("edit")}
              >
                <PencilIcon />
                Rename
              </Button>
            </>
          ) : view === "edit" ? (
            <>
              <Button
                key="switch-view"
                variant="danger-soft"
                className="sm:mr-auto"
                onClick={() => {
                  setRemoveFrom("edit");
                  setView("remove");
                }}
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
                onClick={() => setView(removeFrom)}
              >
                Cancel
              </Button>
              <Button
                key="remove"
                type="submit"
                form={removeFormId}
                variant="danger"
                disabled={removePending}
              >
                {removePending ? "Removing…" : "Remove"}
              </Button>
            </>
          )
        }
      >
        {view === "detail" && detail ? (
          <MemberDetail
            memberId={memberId}
            {...detail}
            action={
              <Button
                variant="ghost"
                onClick={() => {
                  if (!isRepeatTap()) saveMe(isMe ? undefined : memberId);
                }}
              >
                {isMe ? "Not me" : "This is me"}
              </Button>
            }
          />
        ) : view === "edit" ? (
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
        ) : view === "remove" ? (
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
        ) : null}
      </Modal>
    </>
  );
}
