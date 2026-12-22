"use client";

import { startTransition, useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import {
  useToast,
  useToastOnSuccess,
  type ShowToast,
} from "@/components/Toast";
import type { Member } from "@/features/member/service";
import { formatMoney, type Money } from "@/lib/money";
import { settleAction, undoPaymentAction } from "./actions";
import {
  initialSettleFormState,
  initialUndoPaymentFormState,
  readSettleForm,
  readUndoPaymentForm,
  settleFormError,
  settleToastMessage,
  toAmountFieldValue,
  toSettleFormState,
  toUndoPaymentFormState,
  type SettleFormState,
} from "./formState";

type Props = {
  groupId: string;
  from: Member;
  to: Member;
  amount: Money;
  /** The newest payment from `from` to `to` on this page, "" when none. */
  lastPaymentId: string;
};

/**
 * "Mark as paid" button + confirm Modal for one "Who pays whom" line: records
 * that `from` paid `to` the full suggested `amount`. On success the Modal
 * closes and the page refreshes; the line usually disappears, but the
 * recomputed balance can contain the same line again. On error the Modal
 * (re)opens with the alert. A "Payment marked" toast offers Undo; it can
 * also be undone from PaymentsSection. If a payment between the two was
 * recorded or undone after this page loaded, nothing is saved: the Modal
 * closes, the page refreshes and the toast says so.
 */
export function SettleForm({
  groupId,
  from,
  to,
  amount,
  lastPaymentId,
}: Props) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const amountValue = toAmountFieldValue(amount);
  const showToast = useToast();
  const [state, formAction, pending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(settleAction, (error, formData) =>
        toSettleFormState(error, readSettleForm(formData)),
      ),
      ({ settlementId, changed }) => ({
        message: settleToastMessage({ changed }),
        extra: settlementId
          ? {
              // Just "Undo": the toast's text names what it undoes.
              label: "Undo",
              onAction: () => undoFromToast(groupId, settlementId, showToast),
            }
          : "failed",
      }),
    ),
    initialSettleFormState(groupId, from.id, to.id, amountValue, lastPaymentId),
  );
  // No error -> close, whatever the keys: the recomputed balance can contain a
  // line with this line's key, which keeps this mounted (docs/decisions.md).
  // Same check as AddMemberForm: a finished submit is the only source of a
  // new state object. Error -> open, even if the user closed the Modal while
  // it was pending, so an unsaved payment is never silent.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setOpen(state.error !== null);
  }
  // Same dismissal as AddMemberForm: the state the user closed the Modal on
  // keeps its error hidden on reopen; a finished submit shows again.
  const [dismissed, setDismissed] = useState<SettleFormState | null>(null);

  const error = state !== dismissed ? settleFormError(state) : undefined;
  const line = `${from.name} pays ${to.name} ${formatMoney(amount)}`;

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        className="shrink-0 max-sm:px-3"
      >
        {/* Shorter on phones, to leave room for the names. No aria-label: the
            name must start with the words shown (voice control), and they
            differ by width; the hidden rest says which line. */}
        <span className="sm:hidden">Mark paid</span>
        <span className="max-sm:hidden">Mark as paid</span>
        <span className="sr-only">{line}</span>
      </Button>
      {/* Generic title: Modal's heading has no break-words, so the possibly
          long names go in the body instead. */}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissed(state);
        }}
        title="Mark as paid?"
        actions={
          // Outside the <form> (Modal footer), so tied to it with form={formId}.
          <Button type="submit" form={formId} disabled={pending}>
            {pending ? "Saving…" : "Mark as paid"}
          </Button>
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
            {`${from.name} paid ${to.name} ${formatMoney(amount)}. You can undo it under Payments.`}
          </p>
          {/* Values come from props (the line), never from the form state. */}
          <input type="hidden" name="groupId" value={groupId} />
          <input type="hidden" name="fromId" value={from.id} />
          <input type="hidden" name="toId" value={to.id} />
          <input type="hidden" name="amount" value={amountValue} />
          <input type="hidden" name="lastPaymentId" value={lastPaymentId} />
        </form>
      </Modal>
    </>
  );
}

/**
 * The "Payment marked" toast's Undo: the same action as the Payments tab's
 * Undo, then a toast with the outcome. A failure is a toast too, "Error:"
 * first: there is no form here to hold an alert (DESIGN_SYSTEM.md).
 */
export function undoFromToast(
  groupId: string,
  settlementId: string,
  showToast: ShowToast,
) {
  startTransition(() =>
    undoPayment(groupId, settlementId, showToast, undoPaymentAction),
  );
}

/** undoFromToast's work, with the action passed in (unit tests). */
export async function undoPayment(
  groupId: string,
  settlementId: string,
  showToast: ShowToast,
  undo: typeof undoPaymentAction,
) {
  const formData = new FormData();
  formData.set("groupId", groupId);
  formData.set("settlementId", settlementId);
  const result = await keepFormOnFailure(undo, (error, sent) =>
    toUndoPaymentFormState(error, readUndoPaymentForm(sent)),
  )(initialUndoPaymentFormState(groupId, settlementId), formData);
  if (result.error === null) showToast("Payment undone");
  else showToast("Error: could not undo. Try again under Payments.", "failed");
}
