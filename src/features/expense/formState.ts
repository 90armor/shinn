import { toAmountFieldValue } from "@/features/settlement/formState";
import type { AppError } from "@/lib/appError";
import {
  formError,
  readFormFields,
  readFormList,
  toFormState,
  type FormState,
} from "@/lib/formState";
import type { Expense } from "./service";

// Hidden groupId and timeZone (the browser's, for the date range) + visible
// payer, amount, description, date and participant checkboxes.
export const ADD_EXPENSE_TEXT_FIELDS = [
  "groupId",
  "payerId",
  "amount",
  "description",
  "date",
  "timeZone",
] as const;
type AddExpenseTextField = (typeof ADD_EXPENSE_TEXT_FIELDS)[number];
export type AddExpenseField = AddExpenseTextField | "participantIds";
const ADD_EXPENSE_VISIBLE_FIELDS = [
  "payerId",
  "amount",
  "description",
  "date",
  "participantIds",
] as const;

export type AddExpenseFormValues = Record<AddExpenseTextField, string> & {
  participantIds: string[];
};
export type AddExpenseFormState = FormState<
  AddExpenseField,
  AddExpenseFormValues
>;

/**
 * Also the state after a successful add, so every field clears. The date and
 * time zone are blank: both are the browser's, so AddExpenseForm fills them in.
 */
export function initialAddExpenseFormState(
  groupId: string,
): AddExpenseFormState {
  return {
    error: null,
    values: {
      groupId,
      payerId: "",
      amount: "",
      description: "",
      date: "",
      timeZone: "",
      participantIds: [],
    },
  };
}

export function readAddExpenseForm(formData: FormData): AddExpenseFormValues {
  return {
    ...readFormFields(formData, ADD_EXPENSE_TEXT_FIELDS),
    participantIds: readFormList(formData, "participantIds"),
  };
}

export function toAddExpenseFormState(
  error: AppError,
  values: AddExpenseFormValues,
): AddExpenseFormState {
  return toFormState(error, values);
}

export function addExpenseFormError(
  state: AddExpenseFormState,
): string | undefined {
  return formError(state, ADD_EXPENSE_VISIBLE_FIELDS);
}

// ---- Edit: the add fields plus the hidden expenseId ----

export const EDIT_EXPENSE_TEXT_FIELDS = [
  ...ADD_EXPENSE_TEXT_FIELDS,
  "expenseId",
] as const;
export type EditExpenseField = AddExpenseField | "expenseId";
export type EditExpenseFormValues = AddExpenseFormValues & {
  expenseId: string;
};
export type EditExpenseFormState = FormState<
  EditExpenseField,
  EditExpenseFormValues
>;

/** Starts from the saved expense; the amount is a plain number parseAmount reads back. */
export function initialEditExpenseFormState(
  groupId: string,
  expense: Expense,
): EditExpenseFormState {
  return {
    error: null,
    values: {
      groupId,
      expenseId: expense.id,
      payerId: expense.payer.id,
      amount: toAmountFieldValue(expense.amount),
      description: expense.description ?? "",
      date: expense.date,
      // The browser's; EditExpenseForm sends it, not this state.
      timeZone: "",
      participantIds: expense.participants.map((member) => member.id),
    },
  };
}

export function readEditExpenseForm(formData: FormData): EditExpenseFormValues {
  return {
    ...readFormFields(formData, EDIT_EXPENSE_TEXT_FIELDS),
    participantIds: readFormList(formData, "participantIds"),
  };
}

export function toEditExpenseFormState(
  error: AppError,
  values: EditExpenseFormValues,
): EditExpenseFormState {
  return toFormState(error, values);
}

/** Same visible fields as add: groupId/expenseId errors and non-field errors show at the top. */
export function editExpenseFormError(
  state: EditExpenseFormState,
): string | undefined {
  return formError(state, ADD_EXPENSE_VISIBLE_FIELDS);
}

// ---- Delete: two hidden ids, no visible fields ----

export const DELETE_EXPENSE_FIELDS = ["groupId", "expenseId"] as const;
export type DeleteExpenseField = (typeof DELETE_EXPENSE_FIELDS)[number];
export type DeleteExpenseFormState = FormState<DeleteExpenseField>;

export function initialDeleteExpenseFormState(
  groupId: string,
  expenseId: string,
): DeleteExpenseFormState {
  return { error: null, values: { groupId, expenseId } };
}

export function readDeleteExpenseForm(
  formData: FormData,
): Record<DeleteExpenseField, string> {
  return readFormFields(formData, DELETE_EXPENSE_FIELDS);
}

export function toDeleteExpenseFormState(
  error: AppError,
  values: Record<DeleteExpenseField, string>,
): DeleteExpenseFormState {
  return toFormState(error, values);
}

/** Every error shows at the top: the form has no visible fields. */
export function deleteExpenseFormError(
  state: DeleteExpenseFormState,
): string | undefined {
  return formError(state, []);
}
