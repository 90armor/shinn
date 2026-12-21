"use server";

import { refresh } from "next/cache";
import { getDb } from "@/server/db";
import {
  initialUndoPaymentFormState,
  readSettleForm,
  readUndoPaymentForm,
  toSettleFormState,
  toUndoPaymentFormState,
  type SettleFormState,
  type UndoPaymentFormState,
} from "./formState";
import { addSettlement, deleteSettlement } from "./service";

// Thin: FormData -> service (which validates, including that both ids belong
// to this group) -> form state. On success, refresh() re-renders /groups/[id]
// in the same response with the recomputed balance; SettleForm closes its
// Modal on the success state (the same line can come back, so it may stay
// mounted) and shows "Payment marked" with an Undo for `settlementId`.
// A page too old to mark the line (`changed`) is refreshed too, and the toast
// says nothing was saved. No try/catch: the service catches DB errors, and
// refresh() does not throw.
export async function settleAction(
  _prevState: SettleFormState,
  formData: FormData,
): Promise<SettleFormState> {
  const values = readSettleForm(formData);
  const result = await addSettlement(getDb(), values);
  if (!result.ok) {
    const state = toSettleFormState(result.error, values);
    if (state.changed) refresh();
    return state;
  }

  refresh();
  return { error: null, values, settlementId: result.value.id };
}

// Undo: on success the payment's line disappears from Payments (refresh),
// unmounting its UndoPaymentForm, and the balance shows it as owed again.
export async function undoPaymentAction(
  _prevState: UndoPaymentFormState,
  formData: FormData,
): Promise<UndoPaymentFormState> {
  const values = readUndoPaymentForm(formData);
  const result = await deleteSettlement(getDb(), values);
  if (!result.ok) return toUndoPaymentFormState(result.error, values);

  refresh();
  return initialUndoPaymentFormState(values.groupId, values.settlementId);
}
