"use client";

import { useActionState, useCallback, useId, useState } from "react";
import { Button } from "@/components/Button";
import {
  ArrowLeftIcon,
  LockIcon,
  PencilIcon,
  TrashIcon,
} from "@/components/Icons";
import { Input } from "@/components/Input";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { useToastOnSuccess } from "@/components/Toast";
import type { CurrencyCode } from "@/lib/currency";
import { cx } from "@/lib/cx";
import { fieldError } from "@/lib/formState";
import { GROUP_NAME_MAX_LENGTH } from "@/lib/limits";
import { DELETED_KEEP_DAYS } from "@/lib/retention";
import { deleteGroupAction, renameGroupAction } from "./actions";
import {
  deleteGroupFormError,
  initialDeleteGroupFormState,
  initialRenameGroupFormState,
  readDeleteGroupForm,
  readRenameGroupForm,
  renameGroupFormError,
  toDeleteGroupFormState,
  toRenameGroupFormState,
  type DeleteGroupFormState,
  type RenameGroupFormState,
} from "./formState";
import { LeaveDeletedGroup } from "./LeaveDeletedGroup";
import { ShareGroup } from "./ShareGroup";

export type EditGroupFormProps = {
  groupId: string;
  name: string;
  /** Shown read-only (decision 7): a group's currency never changes. */
  currency: CurrencyCode;
  /** Classes for the Edit button (hidden on phones, where "⋯" opens it). */
  triggerClassName?: string;
  /** Bumped by the phone "⋯" menu (its "Settings"): each new value opens the Modal. */
  openRequest?: number;
};

const ALERT =
  "rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger";

/**
 * "Edit" button next to the group title + "Edit group" Modal. The Modal has
 * two views, so no Modal ever opens inside another (as in EditExpenseForm):
 * "edit" (the name, Save, Delete group…) and "delete" (a confirmation).
 * Save: success closes the Modal and the page refreshes; an error keeps it
 * open. Delete: an error keeps the confirmation open; success mounts
 * LeaveDeletedGroup, which drops the group from this device's recent list,
 * goes home and shows the "Group deleted" toast with Undo. The Modal stays open with "Deleting…" until then, and closes
 * itself when the page is left; or the user closed it meanwhile.
 */
export function EditGroupForm({
  groupId,
  name,
  currency,
  triggerClassName,
  openRequest = 0,
}: EditGroupFormProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"edit" | "delete">("edit");
  // Bumped on every open: the edit <form> remounts, so a name typed but never
  // submitted is dropped (the <dialog> stays mounted while closed) and the
  // field starts again from the saved name.
  const [opened, setOpened] = useState(0);
  const editFormId = useId();
  const deleteFormId = useId();
  const [editState, editAction, editPending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(renameGroupAction, (error, formData) =>
        toRenameGroupFormState(error, readRenameGroupForm(formData)),
      ),
      "Group renamed",
    ),
    initialRenameGroupFormState(groupId, name),
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    keepFormOnFailure(deleteGroupAction, (error, formData) =>
      toDeleteGroupFormState(error, readDeleteGroupForm(formData)),
    ),
    initialDeleteGroupFormState(groupId),
  );

  // A finished submit is the only source of a new state object (see
  // AddMemberForm). Rename: no error -> close, error -> (re)open on the edit
  // view. Delete: no error -> leave the page (LeaveDeletedGroup) with the
  // Modal as it is, error -> (re)open on the delete view. The view is set too,
  // because Close (or a switch) while the submit was pending may have left
  // the other view, where this error would not show.
  const [seenEdit, setSeenEdit] = useState(editState);
  if (editState !== seenEdit) {
    setSeenEdit(editState);
    setOpen(editState.error !== null);
    if (editState.error !== null) setView("edit");
  }
  const [deleted, setDeleted] = useState(false);
  const onLeft = useCallback(() => setDeleted(false), []);
  const [seenDelete, setSeenDelete] = useState(deleteState);
  if (deleteState !== seenDelete) {
    setSeenDelete(deleteState);
    if (deleteState.error === null) {
      setDeleted(true);
    } else {
      setOpen(true);
      setView("delete");
    }
  }

  // The states the user closed the Modal on keep their errors hidden on reopen.
  const [dismissedEdit, setDismissedEdit] =
    useState<RenameGroupFormState | null>(null);
  const [dismissedDelete, setDismissedDelete] =
    useState<DeleteGroupFormState | null>(null);
  const showEditErrors = editState !== dismissedEdit;
  const editTopError = showEditErrors
    ? renameGroupFormError(editState)
    : undefined;
  const deleteError =
    deleteState !== dismissedDelete
      ? deleteGroupFormError(deleteState)
      : undefined;
  const deleting = deletePending || deleted;

  function start() {
    setView("edit");
    setOpened((count) => count + 1);
    setOpen(true);
  }

  // A request from the "⋯" menu opens it as the button does; nothing to
  // edit once deleted (the button is disabled then too).
  const [seenRequest, setSeenRequest] = useState(openRequest);
  if (openRequest !== seenRequest) {
    setSeenRequest(openRequest);
    if (!deleted) start();
  }

  return (
    <>
      {deleted && (
        <LeaveDeletedGroup groupId={groupId} name={name} onLeft={onLeft} />
      )}
      {/* shrink-0: next to a possibly long title in a flex row. */}
      {/* Disabled once deleted: nothing to edit while the page is leaving. */}
      <Button
        variant="secondary"
        size="icon"
        className={cx("shrink-0", triggerClassName)}
        aria-label="Edit group"
        title="Edit group"
        disabled={deleted}
        onClick={start}
      >
        <PencilIcon />
      </Button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setView("edit");
          setDismissedEdit(editState);
          setDismissedDelete(deleteState);
        }}
        title={view === "edit" ? "Edit group" : "Delete group?"}
        actions={
          // Outside the <form> (Modal footer), so tied to it with form={id}.
          // Keys as in ExpenseItem: the first button (red Delete… / grey Back)
          // keeps one key so keyboard focus stays on it across views; the
          // main buttons get their own, so Save never morphs into the red one.
          view === "edit" ? (
            <>
              <Button
                key="switch-view"
                variant="danger-soft"
                className="sm:mr-auto"
                onClick={() => setView("delete")}
              >
                <TrashIcon />
                Delete group…
              </Button>
              <Button
                key="save"
                type="submit"
                form={editFormId}
                disabled={editPending}
              >
                {editPending ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <>
              <Button
                key="switch-view"
                variant="secondary"
                disabled={deleting}
                onClick={() => setView("edit")}
              >
                <ArrowLeftIcon />
                Back
              </Button>
              <Button
                key="delete"
                type="submit"
                form={deleteFormId}
                variant="danger"
                disabled={deleting}
              >
                <TrashIcon />
                {deleting ? "Deleting…" : "Delete group"}
              </Button>
            </>
          )
        }
      >
        {view === "edit" ? (
          <form
            key={opened}
            id={editFormId}
            action={editAction}
            className="flex flex-col gap-4"
          >
            {editTopError && (
              <p role="alert" className={ALERT}>
                Error: {editTopError}
              </p>
            )}
            <input type="hidden" name="groupId" value={groupId} />
            <Input
              label="Group name"
              name="name"
              autoComplete="off"
              hint={`Up to ${GROUP_NAME_MAX_LENGTH} characters`}
              defaultValue={
                // While a failed save is on screen: what the user typed.
                // Otherwise: the name as saved now, from props refreshed by
                // the server (another tab may have renamed it).
                editState.error && showEditErrors ? editState.values.name : name
              }
              error={showEditErrors ? fieldError(editState, "name") : undefined}
            />
            {/* Read-only (decision 7): text, not a field, so nothing posts
                it; the padlock and the line say why it can't change. */}
            <div className="flex items-center justify-between gap-3 rounded-md px-3.5 py-3 inset-ring inset-ring-border">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-sm font-medium text-ink">Currency</p>
                <p className="text-sm text-muted">
                  Set when the group was made. It can&apos;t change.
                </p>
              </div>
              <p className="flex shrink-0 items-center gap-1.5 font-semibold text-ink">
                <LockIcon />
                {currency}
              </p>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <form
              id={deleteFormId}
              action={deleteAction}
              className="flex flex-col gap-4"
            >
              {deleteError && (
                <p role="alert" className={ALERT}>
                  Error: {deleteError}
                </p>
              )}
              <p className="break-words text-muted">
                {`“${name}” and all its members, expenses, payments and activity will be deleted for everyone with the link. You can restore it from the link for ${DELETED_KEEP_DAYS} days.`}
              </p>
              <input type="hidden" name="groupId" value={groupId} />
            </form>
            {/* Once the toast is gone, the link is the only way back. The field,
              not CopyLinkButton: its fallback opens a Modal inside this one. */}
            <ShareGroup groupId={groupId} justCreated={false} />
          </div>
        )}
      </Modal>
    </>
  );
}
