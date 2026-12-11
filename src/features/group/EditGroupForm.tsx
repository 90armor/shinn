"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { Modal } from "@/components/Modal";
import { fieldError } from "@/lib/formState";
import { GROUP_NAME_MAX_LENGTH } from "@/lib/limits";
import { renameGroupAction } from "./actions";
import {
  initialRenameGroupFormState,
  renameGroupFormError,
  type RenameGroupFormState,
} from "./formState";

export type EditGroupFormProps = { groupId: string; name: string };

/**
 * "Edit" button next to the group title + "Edit group" Modal (the name).
 * Save: success closes the Modal and the page refreshes; an error keeps it
 * open. Same seen/dismissed pattern as EditExpenseForm.
 */
export function EditGroupForm({ groupId, name }: EditGroupFormProps) {
  const [open, setOpen] = useState(false);
  // Bumped on every open: the <form> remounts, so a name typed but never
  // submitted is dropped (the <dialog> stays mounted while closed) and the
  // field starts again from the saved name.
  const [opened, setOpened] = useState(0);
  const formId = useId();
  const [state, formAction, pending] = useActionState(
    renameGroupAction,
    initialRenameGroupFormState(groupId, name),
  );

  // A finished submit is the only source of a new state object (see
  // AddMemberForm): no error -> close, error -> (re)open.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setOpen(state.error !== null);
  }
  // The state the user closed the Modal on keeps its errors hidden on reopen.
  const [dismissed, setDismissed] = useState<RenameGroupFormState | null>(null);
  const showErrors = state !== dismissed;
  const topError = showErrors ? renameGroupFormError(state) : undefined;

  return (
    <>
      {/* shrink-0: next to a possibly long title in a flex row. */}
      <Button
        variant="secondary"
        className="shrink-0"
        aria-label="Edit group"
        onClick={() => {
          setOpened((count) => count + 1);
          setOpen(true);
        }}
      >
        Edit
      </Button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissed(state);
        }}
        title="Edit group"
        actions={
          // Outside the <form> (Modal footer), so tied to it with form={formId}.
          <Button type="submit" form={formId} disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        }
      >
        <form
          key={opened}
          id={formId}
          action={formAction}
          className="flex flex-col gap-4"
        >
          {topError && (
            <p
              role="alert"
              className="rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger"
            >
              Error: {topError}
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
              // Otherwise: the name as saved now, from props refreshed by the
              // server (another tab may have renamed it).
              state.error && showErrors ? state.values.name : name
            }
            error={showErrors ? fieldError(state, "name") : undefined}
          />
        </form>
      </Modal>
    </>
  );
}
