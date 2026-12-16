"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { ChipButton } from "@/components/ChipButton";
import { Input } from "@/components/Input";
import { Modal } from "@/components/Modal";
import { fieldError } from "@/lib/formState";
import { MEMBER_NAME_MAX_LENGTH } from "@/lib/limits";
import { addMemberAction } from "./actions";
import {
  addMemberFormError,
  initialAddMemberFormState,
  type AddMemberFormState,
} from "./formState";

/**
 * "Add member" button + Modal with the form. Closes on success, (re)opens on
 * error. `trigger="chip"` draws the opener as a dashed "+ Add member" chip
 * (Get started card); its accessible name stays "Add member".
 */
export function AddMemberForm({
  groupId,
  trigger = "button",
}: {
  groupId: string;
  trigger?: "button" | "chip";
}) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const [state, formAction, pending] = useActionState(
    addMemberAction,
    initialAddMemberFormState(groupId),
  );
  // useActionState returns its stored initial state object until a submit
  // finishes, so seen === state on every render before that (Strict Mode's
  // double render included). A finished submit is the only source of a new
  // object: no error -> close (never open), error -> open, even if the user
  // closed the Modal while it was pending.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setOpen(state.error !== null);
  }
  // The state the user closed the Modal on: its errors stay hidden on reopen.
  // A finished submit is a new object, so its errors show again.
  const [dismissed, setDismissed] = useState<AddMemberFormState | null>(null);
  const showErrors = state !== dismissed;
  const topError = showErrors ? addMemberFormError(state) : undefined;

  // React resets uncontrolled fields after an action; defaultValue comes from
  // state.values, so a failed submit keeps the name and a success clears it.
  // The <dialog> stays mounted while closed, so Close/Esc keeps a draft.
  return (
    <>
      {trigger === "chip" ? (
        <ChipButton
          dashed
          aria-label="Add member"
          onClick={() => setOpen(true)}
        >
          + Add member
        </ChipButton>
      ) : (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Add member
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissed(state);
        }}
        title="Add member"
        actions={
          // Outside the <form> (Modal footer), so tied to it with form={formId}.
          <Button type="submit" form={formId} disabled={pending}>
            {pending ? "Adding…" : "Add member"}
          </Button>
        }
      >
        <form id={formId} action={formAction} className="flex flex-col gap-4">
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
            label="Member name"
            name="name"
            autoComplete="off"
            placeholder="Aung Aung"
            hint={`Up to ${MEMBER_NAME_MAX_LENGTH} characters`}
            defaultValue={state.values.name}
            error={showErrors ? fieldError(state, "name") : undefined}
          />
        </form>
      </Modal>
    </>
  );
}
