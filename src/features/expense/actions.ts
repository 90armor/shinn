"use server";

import { refresh } from "next/cache";
import { getDb } from "@/server/db";
import {
  initialAddExpenseFormState,
  initialDeleteExpenseFormState,
  readAddExpenseForm,
  readDeleteExpenseForm,
  readEditExpenseForm,
  toAddExpenseFormState,
  toDeleteExpenseFormState,
  toEditExpenseFormState,
  type AddExpenseFormState,
  type DeleteExpenseFormState,
  type EditExpenseFormState,
} from "./formState";
import {
  addExpense,
  deleteExpense,
  restoreExpense,
  updateExpense,
} from "./service";

// Thin: FormData -> service (which validates, including that every id belongs
// to this group) -> form state. On success, refresh() re-renders /groups/[id]
// in the same response (no try/catch: the service catches DB errors, and
// refresh() does not throw).
export async function addExpenseAction(
  _prevState: AddExpenseFormState,
  formData: FormData,
): Promise<AddExpenseFormState> {
  const values = readAddExpenseForm(formData);
  const result = await addExpense(getDb(), values);
  if (!result.ok) {
    // An earlier try was saved: show it, and let the next press add this one,
    // as a new expense.
    if (result.error.code === "CONFLICT") {
      refresh();
      return toAddExpenseFormState(result.error, { ...values, expenseId: "" });
    }
    return toAddExpenseFormState(result.error, values);
  }

  refresh();
  // Cleared state: amount/description/payer reset, every member checked again.
  return initialAddExpenseFormState(values.groupId);
}

// Same shape as add. On success the state keeps the saved values (no error),
// so ExpenseItem closes its Modal and a reopen shows what was saved. An
// expense that changed since the form was opened (CONFLICT) is refreshed too,
// so the form can show what changed (editConflict.ts).
export async function updateExpenseAction(
  _prevState: EditExpenseFormState,
  formData: FormData,
): Promise<EditExpenseFormState> {
  const values = readEditExpenseForm(formData);
  const result = await updateExpense(getDb(), values);
  if (!result.ok) {
    if (result.error.code === "CONFLICT") refresh();
    return toEditExpenseFormState(result.error, values);
  }

  refresh();
  return { error: null, values };
}

// On success the row disappears (refresh), unmounting its EditExpenseForm.
export async function deleteExpenseAction(
  _prevState: DeleteExpenseFormState,
  formData: FormData,
): Promise<DeleteExpenseFormState> {
  const values = readDeleteExpenseForm(formData);
  const result = await deleteExpense(getDb(), values);
  if (!result.ok) return toDeleteExpenseFormState(result.error, values);

  refresh();
  return initialDeleteExpenseFormState(values.groupId, values.expenseId);
}

// Restore a deleted expense: the same two ids as delete, so the same form
// state. On success the expense is back in the list (refresh).
export async function restoreExpenseAction(
  _prevState: DeleteExpenseFormState,
  formData: FormData,
): Promise<DeleteExpenseFormState> {
  const values = readDeleteExpenseForm(formData);
  const result = await restoreExpense(getDb(), values);
  if (!result.ok) return toDeleteExpenseFormState(result.error, values);

  refresh();
  return initialDeleteExpenseFormState(values.groupId, values.expenseId);
}
