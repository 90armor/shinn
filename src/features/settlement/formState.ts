import type { Member } from "@/features/member/service";
import type { AppError } from "@/lib/appError";
import {
  formError,
  readFormFields,
  toFormState,
  type FormState,
} from "@/lib/formState";
import { formatAmount, formatMoney, type Money } from "@/lib/money";
import type { Settlement } from "./service";

// Mark as paid: every field is hidden (the line it belongs to), so every error
// shows in the toast (settleToastMessage). A part payment (PartPaymentForm)
// sends the same fields plus `lineAmount`, "" from Mark as paid.
export const SETTLE_FIELDS = [
  "groupId",
  "fromId",
  "toId",
  "amount",
  "lastPaymentId",
  "lineAmount",
] as const;
export type SettleField = (typeof SETTLE_FIELDS)[number];
export type SettleFormValues = Record<SettleField, string>;
/**
 * After a successful submit, `settlementId` is the new payment (the toast's
 * Undo). `changed`: not saved, because a payment between the two was recorded
 * or undone after the page loaded; it is not an `error`, as the action then
 * refreshes the page (docs/decisions/balance-settle.md).
 */
export type SettleFormState = FormState<SettleField> & {
  settlementId?: string;
  changed?: true;
};

/** One "Who pays whom" line, as the toast names it. */
export type SettleLine = {
  from: Pick<Member, "name">;
  to: Pick<Member, "name">;
  amount: Money;
};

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

/** The toast's text once a payment was saved, or was not. */
export function settleToastMessage(
  state: SettleFormState,
  { from, to, amount }: SettleLine,
): string {
  if (state.changed) {
    return `Not saved: a payment between ${from.name} and ${to.name} was already recorded or undone. Check Payments.`;
  }
  const error = formError(state, []);
  if (error !== undefined) {
    return `Error: ${from.name} pays ${to.name} ${formatMoney(amount)}. ${error}`;
  }
  return `${from.name} paid ${to.name} ${formatMoney(amount)}`;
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
