"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { CurrencyCode } from "@/lib/currency";
import { fieldError } from "@/lib/formState";
import { formatMoney } from "@/lib/money";
import { deleteExpenseAction, updateExpenseAction } from "./actions";
import { useBrowserTimeZone } from "./browserClock";
import { ExpenseFields } from "./ExpenseFields";
import { NO_DESCRIPTION_TEXT } from "./RepeatList";
import {
  deleteExpenseFormError,
  editExpenseFormError,
  initialDeleteExpenseFormState,
  initialEditExpenseFormState,
  type DeleteExpenseFormState,
  type EditExpenseFormState,
} from "./formState";
import type { Expense } from "./service";

export type EditExpenseFormProps = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly { id: string; name: string }[];
  expense: Expense;
};

const ALERT =
  "rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger";

/**
 * One expense row's opener (its description, as a link-style button) and its
 * Modal. The Modal has two views, so no Modal ever opens inside another:
 * "edit" (the expense fields, Save, Delete…) and "delete" (a confirmation).
 * Save: success closes the Modal and the page refreshes; an error keeps it
 * open. Delete: success removes the row (refresh), unmounting this; an error
 * keeps the confirmation open. Same seen/dismissed pattern as AddExpenseForm.
 * ExpensesSection keys rows by expense id, so this state stays with its row.
 */
export function EditExpenseForm({
  groupId,
  currency,
  members,
  expense,
}: EditExpenseFormProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"edit" | "delete">("edit");
  // Bumped on every open: the edit <form> remounts, so fields typed but never
  // submitted are dropped (the <dialog> stays mounted while closed, so the
  // inputs would otherwise keep them) and start again from `defaults`.
  const [opened, setOpened] = useState(0);
  const editFormId = useId();
  // For the date range: the server checks the date against the user's today.
  const timeZone = useBrowserTimeZone();
  const deleteFormId = useId();

  const [editState, editAction, editPending] = useActionState(
    updateExpenseAction,
    initialEditExpenseFormState(groupId, expense),
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteExpenseAction,
    initialDeleteExpenseFormState(groupId, expense.id),
  );

  // A finished submit is the only source of a new state object (see
  // AddExpenseForm): no error -> close, error -> (re)open on the view that
  // shows it, since Close or Delete… may have switched views meanwhile (Back is
  // disabled while a delete is pending).
  const [seenEdit, setSeenEdit] = useState(editState);
  if (editState !== seenEdit) {
    setSeenEdit(editState);
    setOpen(editState.error !== null);
    if (editState.error !== null) setView("edit");
  }
  const [seenDelete, setSeenDelete] = useState(deleteState);
  if (deleteState !== seenDelete) {
    setSeenDelete(deleteState);
    setOpen(deleteState.error !== null);
    if (deleteState.error !== null) setView("delete");
  }

  // The states the user closed the Modal on keep their errors hidden on reopen.
  const [dismissedEdit, setDismissedEdit] =
    useState<EditExpenseFormState | null>(null);
  const [dismissedDelete, setDismissedDelete] =
    useState<DeleteExpenseFormState | null>(null);
  const showEditErrors = editState !== dismissedEdit;
  const editTopError = showEditErrors
    ? editExpenseFormError(editState)
    : undefined;
  const deleteError =
    deleteState !== dismissedDelete
      ? deleteExpenseFormError(deleteState)
      : undefined;

  const amount = formatMoney(expense.amount);
  // Starts with the visible text (WCAG 2.5.3 Label in Name), so "click No
  // description" works with voice control too.
  const name = `${expense.description ?? NO_DESCRIPTION_TEXT}, ${amount}`;
  const what =
    expense.description === null
      ? `This expense of ${amount}`
      : `“${expense.description}” ${amount}`;

  return (
    <>
      {/* -ml-4: the text lines up with the line below it (the button's px-4).
          max-w-full + its own span: a long word wraps instead of widening the
          button (bare text in a flex box can't shrink below its longest word). */}
      <Button
        variant="ghost"
        className="-ml-4 max-w-full text-left"
        aria-label={`Edit expense: ${name}`}
        onClick={() => {
          setView("edit");
          setOpened((count) => count + 1);
          setOpen(true);
        }}
      >
        <span className="min-w-0 break-words">
          {expense.description ?? NO_DESCRIPTION_TEXT}
        </span>
      </Button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setView("edit");
          setDismissedEdit(editState);
          setDismissedDelete(deleteState);
        }}
        title={view === "edit" ? "Edit expense" : "Delete expense?"}
        actions={
          // Outside the <form> (Modal footer), so tied to it with form={id}.
          // Keys: the secondary button (Delete… / Back) shares one key, so the
          // same node stays focused when a keyboard user switches views. The
          // main buttons get their own keys, so React never turns the teal
          // Save into the red Delete expense with a colour transition.
          view === "edit" ? (
            <>
              <Button
                key="switch-view"
                variant="secondary"
                onClick={() => setView("delete")}
              >
                Delete…
              </Button>
              <Button
                key="save"
                type="submit"
                form={editFormId}
                disabled={editPending}
              >
                {editPending ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <>
              <Button
                key="switch-view"
                variant="secondary"
                disabled={deletePending}
                onClick={() => setView("edit")}
              >
                Back
              </Button>
              <Button
                key="delete"
                type="submit"
                form={deleteFormId}
                variant="danger"
                disabled={deletePending}
              >
                {deletePending ? "Deleting…" : "Delete expense"}
              </Button>
            </>
          )
        }
      >
        {view === "edit" ? (
          <form
            key={opened}
            id={editFormId}
            action={editAction}
            className="flex flex-col gap-4"
          >
            {editTopError && (
              <p role="alert" className={ALERT}>
                Error: {editTopError}
              </p>
            )}
            <input type="hidden" name="groupId" value={groupId} />
            <input type="hidden" name="expenseId" value={expense.id} />
            <input type="hidden" name="timeZone" value={timeZone} />
            <ExpenseFields
              currency={currency}
              members={members}
              defaults={
                // While a failed save is on screen: what the user typed.
                // Otherwise (first open, after a save, after Close, which
                // discards an unsaved edit): the expense as saved now, from
                // props refreshed by the server, never state from mount time,
                // which another tab may have outdated.
                editState.error && showEditErrors
                  ? editState.values
                  : initialEditExpenseFormState(groupId, expense).values
              }
              error={(field) =>
                showEditErrors ? fieldError(editState, field) : undefined
              }
            />
          </form>
        ) : (
          <form
            id={deleteFormId}
            action={deleteAction}
            className="flex flex-col gap-4"
          >
            {deleteError && (
              <p role="alert" className={ALERT}>
                Error: {deleteError}
              </p>
            )}
            <p className="break-words text-muted">
              {`${what} will be removed from this group and the balance. This can't be undone.`}
            </p>
            <input type="hidden" name="groupId" value={groupId} />
            <input type="hidden" name="expenseId" value={expense.id} />
          </form>
        )}
      </Modal>
    </>
  );
}
