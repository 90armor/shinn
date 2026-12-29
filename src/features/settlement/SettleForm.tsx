"use client";

import { startTransition, useId, useRef } from "react";
import { Button } from "@/components/Button";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { useToast, type ShowToast } from "@/components/Toast";
import type { Member } from "@/features/member/service";
import { cx } from "@/lib/cx";
import { formatMoney, type Money } from "@/lib/money";
import { settleAction, undoPaymentAction } from "./actions";
import {
  initialUndoPaymentFormState,
  readSettleForm,
  readUndoPaymentForm,
  settleToastMessage,
  toAmountFieldValue,
  toSettleFormState,
  toUndoPaymentFormState,
  type SettleFormState,
  type SettleLine,
} from "./formState";
import { useSettleLines } from "./SettleLines";

type Props = {
  groupId: string;
  from: Member;
  to: Member;
  amount: Money;
  /** The newest payment from `from` to `to` on this page, "" when none. */
  lastPaymentId: string;
};

/**
 * "Mark as paid" button for one "Who pays whom" line: one press records that
 * `from` paid `to` the full suggested `amount`, and the page refreshes and
 * the line goes; the same line can come back with a later expense. The
 * outcome is always a toast (savePayment): the line has no place for an alert,
 * and usually goes. When a press counts: SettleLines.
 */
export function SettleForm({
  groupId,
  from,
  to,
  amount,
  lastPaymentId,
}: Props) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const showToast = useToast();
  const { savingId, blocked, press } = useSettleLines();
  const saving = savingId === id;
  const line = { from, to, amount };

  return (
    // action, not onSubmit: a press before React has hydrated must never send
    // the ids in a URL.
    <form
      ref={form}
      className="shrink-0"
      action={(formData) =>
        press(id, form.current, () =>
          savePayment(line, formData, showToast, settleAction),
        )
      }
    >
      {/* Values come from props (the line). */}
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="fromId" value={from.id} />
      <input type="hidden" name="toId" value={to.id} />
      <input type="hidden" name="amount" value={toAmountFieldValue(amount)} />
      <input type="hidden" name="lastPaymentId" value={lastPaymentId} />
      {/* aria-disabled, not disabled: that would drop the keyboard's focus. */}
      <Button
        type="submit"
        variant="secondary"
        aria-disabled={blocked || undefined}
        className="max-sm:px-3 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-button"
      >
        {/* Shorter on phones, to leave room for the names. No aria-label: the
            name must start with the words shown (voice control), and they
            differ by width; the hidden rest says which line. While saving the
            words stay, unseen, so the button and the amounts keep their place. */}
        <span className="grid justify-items-center *:col-start-1 *:row-start-1">
          <span className={cx("sm:hidden", saving && "invisible")}>
            Mark paid
          </span>
          <span className={cx("max-sm:hidden", saving && "invisible")}>
            Mark as paid
          </span>
          {saving && <span>Saving…</span>}
        </span>
        <span className="sr-only">
          {`${from.name} pays ${to.name} ${formatMoney(amount)}`}
        </span>
      </Button>
    </form>
  );
}

/**
 * Records the payment and says the outcome in a toast: who paid whom, with
 * Undo (also in PaymentsSection); or, as failed, why it was not recorded.
 * `settle` is passed in for unit tests.
 */
export async function savePayment(
  line: SettleLine,
  formData: FormData,
  showToast: ShowToast,
  settle: typeof settleAction,
) {
  const values = readSettleForm(formData);
  const state = await keepFormOnFailure(settle, (error) =>
    toSettleFormState(error, values),
  )({ error: null, values }, formData);
  showSettleToast(state, line, showToast);
}

/** The outcome of a payment, in full or in part, as savePayment says it. */
export function showSettleToast(
  state: SettleFormState,
  line: SettleLine,
  showToast: ShowToast,
) {
  const { settlementId, values } = state;
  showToast(
    settleToastMessage(state, line),
    settlementId
      ? {
          // Just "Undo": the toast's text names what it undoes.
          label: "Undo",
          onAction: () =>
            undoFromToast(values.groupId, settlementId, showToast),
        }
      : "failed",
  );
}

/**
 * The paid toast's Undo: the same action as the Payments tab's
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
