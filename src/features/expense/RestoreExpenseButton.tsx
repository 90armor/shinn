"use client";

import { startTransition, useTransition } from "react";
import { Button } from "@/components/Button";
import { UndoIcon } from "@/components/Icons";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { useToast, type ShowToast } from "@/components/Toast";
import { restoreExpenseAction } from "./actions";
import {
  deleteExpenseFormError,
  initialDeleteExpenseFormState,
  readDeleteExpenseForm,
  toDeleteExpenseFormState,
} from "./formState";

/**
 * Restores a deleted expense, then says how it went in a toast: "Expense
 * restored", or the error ("Error: …", marked failed so it stays when a
 * dialog opens). A toast, because neither the "Expense deleted" toast's Undo
 * nor the Restore button has a form to hold an alert (as undoPayment). The
 * action is passed in for unit tests.
 */
export async function restoreDeletedExpense(
  groupId: string,
  expenseId: string,
  showToast: ShowToast,
  restore: typeof restoreExpenseAction,
) {
  const formData = new FormData();
  formData.set("groupId", groupId);
  formData.set("expenseId", expenseId);
  const state = await keepFormOnFailure(restore, (error, sent) =>
    toDeleteExpenseFormState(error, readDeleteExpenseForm(sent)),
  )(initialDeleteExpenseFormState(groupId, expenseId), formData);
  const error = deleteExpenseFormError(state);
  if (error === undefined) showToast("Expense restored");
  else showToast(`Error: ${error}`, "failed");
}

/** The "Expense deleted" toast's Undo. */
export function restoreFromToast(
  groupId: string,
  expenseId: string,
  showToast: ShowToast,
) {
  startTransition(() =>
    restoreDeletedExpense(groupId, expenseId, showToast, restoreExpenseAction),
  );
}

export type RestoreExpenseButtonProps = {
  groupId: string;
  expenseId: string;
  /** The expense's description, or "No description": names the button. */
  name: string;
};

/**
 * Restore, for one row of the Expenses tab's deleted list. No confirmation:
 * a restore can itself be undone by deleting again. The row leaves the list
 * on success (refresh).
 */
export function RestoreExpenseButton({
  groupId,
  expenseId,
  name,
}: RestoreExpenseButtonProps) {
  const showToast = useToast();
  const [pending, startRestore] = useTransition();
  return (
    <Button
      variant="secondary"
      className="shrink-0 max-sm:px-3"
      aria-label={`Restore: ${name}`}
      disabled={pending}
      onClick={() =>
        startRestore(() =>
          restoreDeletedExpense(
            groupId,
            expenseId,
            showToast,
            restoreExpenseAction,
          ),
        )
      }
    >
      <UndoIcon />
      {pending ? "Restoring…" : "Restore"}
    </Button>
  );
}
