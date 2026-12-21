import type { AppError } from "@/lib/appError";
import {
  formError,
  readFormFields,
  toFormState,
  type FormState,
} from "@/lib/formState";
import { formatAmount, type Money } from "@/lib/money";
import type { Settlement } from "./service";

// Settle ("Mark as paid") form: every field is hidden (the line it belongs to),
// so every error shows at form level.
export const SETTLE_FIELDS = [
  "groupId",
  "fromId",
  "toId",
  "amount",
  "lastPaymentId",
] as const;
export type SettleField = (typeof SETTLE_FIELDS)[number];
export type SettleFormValues = Record<SettleField, string>;
/**
 * After a successful submit, `settlementId` is the new payment (the toast's
 * Undo). `changed`: not saved, because a payment between the two was recorded
 * or undone after the page loaded. It has no `error`, so the Modal closes and
 * a toast says it: the refreshed list usually no longer has the line, and an
 * alert would go with it (docs/decisions/balance-settle.md).
 */
export type SettleFormState = FormState<SettleField> & {
  settlementId?: string;
  changed?: true;
};

export function initialSettleFormState(
  groupId: string,
  fromId: string,
  toId: string,
  amount: string,
  lastPaymentId: string,
): SettleFormState {
  return {
    error: null,
    values: { groupId, fromId, toId, amount, lastPaymentId },
  };
}

/**
 * The newest payment from `fromId` to `toId` in `settlements` (newest first,
 * as listSettlements returns them), "" when there is none: the hidden
 * `lastPaymentId`.
 */
export function newestPaymentId(
  settlements: readonly Pick<Settlement, "id" | "fromId" | "toId">[],
  fromId: string,
  toId: string,
): string {
  return (
    settlements.find((s) => s.fromId === fromId && s.toId === toId)?.id ?? ""
  );
}

export function readSettleForm(formData: FormData): SettleFormValues {
  return readFormFields(formData, SETTLE_FIELDS);
}

export function toSettleFormState(
  error: AppError,
  values: SettleFormValues,
): SettleFormState {
  // The service's only CONFLICT.
  if (error.code === "CONFLICT") return { error: null, values, changed: true };
  return toFormState(error, values);
}

/** The toast's text once the form has finished without an `error`. */
export function settleToastMessage({
  changed,
}: Pick<SettleFormState, "changed">): string {
  return changed
    ? "Not saved: a payment between these two was already recorded or undone. Check Payments."
    : "Payment marked";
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
