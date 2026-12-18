import type { AppError } from "@/lib/appError";
import {
  formError,
  readFormFields,
  toFormState,
  type FormState,
} from "@/lib/formState";
import { formatAmount, type Money } from "@/lib/money";

// Settle ("Mark as paid") form: every field is hidden (the line it belongs to),
// so every error shows at form level.
export const SETTLE_FIELDS = ["groupId", "fromId", "toId", "amount"] as const;
export type SettleField = (typeof SETTLE_FIELDS)[number];
export type SettleFormValues = Record<SettleField, string>;
/** After a successful submit, `settlementId` is the new payment (the toast's Undo). */
export type SettleFormState = FormState<SettleField> & {
  settlementId?: string;
};

export function initialSettleFormState(
  groupId: string,
  fromId: string,
  toId: string,
  amount: string,
): SettleFormState {
  return { error: null, values: { groupId, fromId, toId, amount } };
}

export function readSettleForm(formData: FormData): SettleFormValues {
  return readFormFields(formData, SETTLE_FIELDS);
}

export function toSettleFormState(
  error: AppError,
  values: SettleFormValues,
): SettleFormState {
  return toFormState(error, values);
}

export function settleFormError(state: SettleFormState): string | undefined {
  return formError(state, []);
}

/**
 * The hidden amount field: a plain number with no thousands separators
 * ("631192" MMK, "631192.00" USD; never "631,192"), which `parseAmount` reads
 * back exactly.
 */
export function toAmountFieldValue(money: Money): string {
  return formatAmount(money).replaceAll(",", "");
}

// ---- Undo a payment: two hidden ids, no visible fields ----

export const UNDO_PAYMENT_FIELDS = ["groupId", "settlementId"] as const;
export type UndoPaymentField = (typeof UNDO_PAYMENT_FIELDS)[number];
export type UndoPaymentFormState = FormState<UndoPaymentField>;

export function initialUndoPaymentFormState(
  groupId: string,
  settlementId: string,
): UndoPaymentFormState {
  return { error: null, values: { groupId, settlementId } };
}

export function readUndoPaymentForm(
  formData: FormData,
): Record<UndoPaymentField, string> {
  return readFormFields(formData, UNDO_PAYMENT_FIELDS);
}

export function toUndoPaymentFormState(
  error: AppError,
  values: Record<UndoPaymentField, string>,
): UndoPaymentFormState {
  return toFormState(error, values);
}

/** Every error shows at the top: the form has no visible fields. */
export function undoPaymentFormError(
  state: UndoPaymentFormState,
): string | undefined {
  return formError(state, []);
}
