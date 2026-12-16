"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { ChipButton } from "@/components/ChipButton";
import { Input } from "@/components/Input";
import { Modal } from "@/components/Modal";
import { fieldError } from "@/lib/formState";
import { MEMBER_NAME_MAX_LENGTH } from "@/lib/limits";
import { renameMemberAction } from "./actions";
import {
  initialRenameMemberFormState,
  renameMemberFormError,
  type RenameMemberFormState,
} from "./formState";

type Props = {
  groupId: string;
  memberId: string;
  memberName: string;
  trigger?: "button" | "chip";
};

/**
 * Rename button + "Rename member" Modal. Save: success closes the Modal and
 * the page refreshes; an error keeps it open. Same seen/dismissed pattern as
 * EditGroupForm. MembersSection keys rows by member id, so this state stays
 * with its row. `trigger="chip"` draws the opener as a chip showing the name
 * (Get started card), still named "Rename <name>"; key those by member id too.
 */
export function RenameMemberForm({
  groupId,
  memberId,
  memberName,
  trigger = "button",
}: Props) {
  const [open, setOpen] = useState(false);
  // Bumped on every open: the <form> remounts, so a name typed but never
  // submitted is dropped (the <dialog> stays mounted while closed) and the
  // field starts again from the saved name.
  const [opened, setOpened] = useState(0);
  const formId = useId();
  const [state, formAction, pending] = useActionState(
    renameMemberAction,
    initialRenameMemberFormState(groupId, memberId, memberName),
  );

  // A finished submit is the only source of a new state object (see
  // AddMemberForm): no error -> close, error -> (re)open.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setOpen(state.error !== null);
  }
  // The state the user closed the Modal on keeps its errors hidden on reopen.
  const [dismissed, setDismissed] = useState<RenameMemberFormState | null>(
    null,
  );
  const showErrors = state !== dismissed;
  const topError = showErrors ? renameMemberFormError(state) : undefined;
  const openModal = () => {
    setOpened((count) => count + 1);
    setOpen(true);
  };

  return (
    <>
      {trigger === "chip" ? (
        <ChipButton aria-label={`Rename ${memberName}`} onClick={openModal}>
          {memberName}
        </ChipButton>
      ) : (
        <Button
          variant="secondary"
          aria-label={`Rename ${memberName}`}
          onClick={openModal}
        >
          Rename
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissed(state);
        }}
        title="Rename member"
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
          <input type="hidden" name="memberId" value={memberId} />
          <Input
            label="Member name"
            name="name"
            autoComplete="off"
            hint={`Up to ${MEMBER_NAME_MAX_LENGTH} characters`}
            defaultValue={
              // While a failed save is on screen: what the user typed.
              // Otherwise: the name as saved now, from props refreshed by the
              // server (another tab may have renamed the member).
              state.error && showErrors ? state.values.name : memberName
            }
            error={showErrors ? fieldError(state, "name") : undefined}
          />
        </form>
      </Modal>
    </>
  );
}
