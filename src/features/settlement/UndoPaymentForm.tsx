"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { UndoIcon } from "@/components/Icons";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { useRepeatTap } from "@/components/repeatTap";
import { useToastOnSuccess } from "@/components/Toast";
import { undoPaymentAction } from "./actions";
import {
  initialUndoPaymentFormState,
  readUndoPaymentForm,
  toUndoPaymentFormState,
  undoPaymentFormError,
  type UndoPaymentFormState,
} from "./formState";

export type UndoPaymentFormProps = {
  groupId: string;
  settlementId: string;
  /** "Bo Bo paid Aung 30.00 USD" */
  line: string;
};

/**
 * Undo button + confirm Modal for one recorded payment. On success the line
 * disappears (refresh), unmounting this; on error the Modal stays open with
 * the alert. Same seen pattern as AddMemberForm and EditExpenseForm: a
 * finished submit with an error (re)opens the Modal, even if the user closed
 * it while pending, so a failed undo is never silent. Dismissed: as
 * MemberItem's Remove view, the error the user closed on stays hidden on reopen.
 */
export function UndoPaymentForm({
  groupId,
  settlementId,
  line,
}: UndoPaymentFormProps) {
  const [open, setOpen] = useState(false);
  const isRepeatTap = useRepeatTap();
  const formId = useId();
  const [state, formAction, pending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(undoPaymentAction, (error, formData) =>
        toUndoPaymentFormState(error, readUndoPaymentForm(formData)),
      ),
      "Payment undone",
    ),
    initialUndoPaymentFormState(groupId, settlementId),
  );
  // A finished submit is the only source of a new state object: no error ->
  // close (the row normally unmounts anyway), error -> (re)open.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setOpen(state.error !== null);
  }
  // The state the user closed the Modal on keeps its error hidden on reopen.
  const [dismissed, setDismissed] = useState<UndoPaymentFormState | null>(null);
  const error = state !== dismissed ? undoPaymentFormError(state) : undefined;

  return (
    <>
      {/* shrink-0: a direct flex item of the payment row; a long line must
          not squeeze it below its text width. The word shows at every width
          (the icon alone was easy to miss); below sm less padding, so the
          names keep room beside the amount on a 320px phone. */}
      <Button
        variant="secondary"
        className="shrink-0 max-sm:px-3"
        aria-label={`Undo payment: ${line}`}
        onClick={() => setOpen(true)}
      >
        <UndoIcon />
        Undo
      </Button>
      {/* Generic title: Modal's heading has no break-words, so the possibly
          long names go in the body instead. */}
      <Modal
        lazy
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissed(state);
        }}
        title="Undo payment?"
        confirm
        actions={
          // Outside the <form> (Modal footer), so tied to it with form={formId}.
          <>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                setDismissed(state);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form={formId}
              variant="danger"
              disabled={pending}
              // The card can come with this under the row's Undo. With an
              // error on it a quick press is a retry.
              onClick={(event) => {
                if (!error && isRepeatTap()) event.preventDefault();
              }}
            >
              {pending ? "Undoing…" : "Undo"}
            </Button>
          </>
        }
      >
        <form id={formId} action={formAction} className="flex flex-col gap-4">
          {error && (
            <p
              role="alert"
              className="rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger"
            >
              Error: {error}
            </p>
          )}
          <p className="break-words text-muted">
            {`${line} will be removed. The balance will show it as owed again.`}
          </p>
          <input type="hidden" name="groupId" value={groupId} />
          <input type="hidden" name="settlementId" value={settlementId} />
        </form>
      </Modal>
    </>
  );
}
