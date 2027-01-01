"use client";

import {
  Fragment,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { AmountText } from "@/components/AmountText";
import { Button } from "@/components/Button";
import { ChevronRightIcon, PencilIcon, TrashIcon } from "@/components/Icons";
import { Initials } from "@/components/Initials";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { useToast, useToastOnSuccess } from "@/components/Toast";
import { useShowError } from "@/components/useShowError";
import { cx } from "@/lib/cx";
import { DELETED_KEEP_DAYS } from "@/lib/retention";
import type { CurrencyCode } from "@/lib/currency";
import { fieldError } from "@/lib/formState";
import {
  formatAmount,
  formatMoney,
  isZero,
  subtractMoney,
  type Money,
} from "@/lib/money";
import { formatCalendarDate } from "@/lib/time";
import { deleteExpenseAction, updateExpenseAction } from "./actions";
import { useBrowserTimeZone } from "./browserClock";
import { conflictLines, mergeEdit, type EditConflict } from "./editConflict";
import { ExpenseFields } from "./ExpenseFields";
import { restoreFromToast } from "./RestoreExpenseButton";
import { personShares, splitLong, splitShort } from "./expenseSummary";
import { NO_DESCRIPTION_TEXT } from "./RepeatList";
import {
  deleteExpenseFormError,
  editExpenseFormError,
  initialDeleteExpenseFormState,
  initialEditExpenseFormState,
  readDeleteExpenseForm,
  readEditExpenseForm,
  toDeleteExpenseFormState,
  toEditExpenseFormState,
  type DeleteExpenseFormState,
  type EditExpenseFormState,
} from "./formState";
import type { Expense } from "./service";
import { versionOf } from "./expenseVersion";

export type ExpenseItemProps = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly { id: string; name: string }[];
  expense: Expense;
};

const ALERT =
  "rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger";

type View = "detail" | "edit" | "delete";

/**
 * One Expenses list row and its Modal. The row is one button: the
 * description over "Paid by Su · split 4 ways", the amount ("65,000 MMK",
 * the currency small and muted) and a chevron. The Modal has three views, so
 * no Modal ever opens inside another: "detail" (date, amount, who paid, how
 * it is split, each person's part with its note; Delete… and Edit), "edit"
 * (the expense fields, Save, Delete…) and "delete" (a confirmation; Cancel
 * returns to the view it came from). Opening always starts on "detail".
 * Save: success closes the Modal and the page refreshes; an error keeps it
 * open. Delete: success removes the row (refresh), unmounting this; an error
 * keeps the confirmation open. Same seen/dismissed pattern as AddExpenseForm.
 * The Modal is lazy: a list of filled, closed dialogs made a big group's page
 * several times larger.
 * ExpensesSection keys rows by expense id, so this state stays with its row.
 */
export function ExpenseItem({
  groupId,
  currency,
  members,
  expense,
}: ExpenseItemProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("detail");
  // Where the delete view's Cancel goes.
  const [deleteFrom, setDeleteFrom] = useState<"detail" | "edit">("detail");
  // Bumped on every open: the edit <form> remounts, so fields typed but never
  // submitted are dropped (once opened, the Modal keeps its content while
  // closed, so the inputs would otherwise keep them) and start again from `defaults`.
  const [opened, setOpened] = useState(0);
  const editFormId = useId();
  // For the date range: the server checks the date against the user's today.
  const timeZone = useBrowserTimeZone();
  const deleteFormId = useId();

  const [editState, editAction, editPending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(updateExpenseAction, (error, formData) =>
        toEditExpenseFormState(error, readEditExpenseForm(formData)),
      ),
      "Expense saved",
    ),
    initialEditExpenseFormState(groupId, expense),
  );
  const editFormRef = useShowError(editState);
  const showToast = useToast();
  const [deleteState, deleteAction, deletePending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(deleteExpenseAction, (error, formData) =>
        toDeleteExpenseFormState(error, readDeleteExpenseForm(formData)),
      ),
      () => ({
        message: "Expense deleted",
        extra: {
          // Just "Undo": the toast's text names what it undoes.
          label: "Undo",
          onAction: () => restoreFromToast(groupId, expense.id, showToast),
        },
      }),
    ),
    initialDeleteExpenseFormState(groupId, expense.id),
  );

  // A finished submit is the only source of a new state object (see
  // AddExpenseForm): no error -> close, error -> (re)open on the view that
  // shows it, since Close or Delete… may have switched views meanwhile (Cancel is
  // disabled while a delete is pending).
  const [seenEdit, setSeenEdit] = useState(editState);
  // The expense the edit form starts from and says it is based on: taken when
  // Edit is pressed, never the live prop, which a refresh already on its way
  // can change while the form is open.
  const [base, setBase] = useState(expense);
  // The last save's conflict, once the refreshed expense is here (it can come
  // a render after the state). From then on the form is based on that one.
  const [conflict, setConflict] = useState<EditConflict | null>(null);
  if (editState !== seenEdit) {
    setSeenEdit(editState);
    setConflict(null);
    setOpen(editState.error !== null);
    if (editState.error !== null) setView("edit");
  }
  if (
    editState.error?.code === "CONFLICT" &&
    conflict === null &&
    editState.values.basedOn === versionOf(base) &&
    versionOf(expense) !== versionOf(base)
  ) {
    setConflict({ base, current: expense, typed: editState.values });
    setBase(expense);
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
  const deleteError =
    deleteState !== dismissedDelete
      ? deleteExpenseFormError(deleteState)
      : undefined;

  const amount = formatMoney(expense.amount);
  const description = expense.description ?? NO_DESCRIPTION_TEXT;
  const what =
    expense.description === null
      ? `This expense of ${amount}`
      : `“${expense.description}” ${amount}`;

  return (
    <>
      {/* The row's text is its accessible name, starting with the
          description (WCAG 2.5.3 Label in Name), so "click No description"
          works with voice control too. min-w-0 + break-words: a long word
          wraps instead of widening the row; the amount stays on one line. */}
      <button
        type="button"
        className="flex w-full min-h-14 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        onClick={() => {
          setView("detail");
          setOpened((count) => count + 1);
          setOpen(true);
        }}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium break-words">{description}</span>
          {/* Breaks only after the "·", never inside "split 4 ways": each
              part is an inline-block, so it moves to the next line whole
              (a part longer than a line still wraps inside). */}
          <span className="text-sm break-words text-muted">
            <span className="inline-block max-w-full">{`Paid by ${expense.payer.name} ·`}</span>{" "}
            <span className="inline-block max-w-full">
              {splitShort(expense)}
            </span>
          </span>
        </span>
        <AmountText money={expense.amount} className="font-semibold" />
        <span className="text-muted">
          <ChevronRightIcon />
        </span>
      </button>
      <Modal
        lazy
        open={open}
        onClose={() => {
          setOpen(false);
          // The card closes as it is; opening sets the view.
          if (view !== "delete") setView("detail");
          setDismissedEdit(editState);
          setDismissedDelete(deleteState);
        }}
        title={
          view === "detail"
            ? description
            : view === "edit"
              ? "Edit expense"
              : "Delete expense?"
        }
        confirm={view === "delete"}
        pullUp={view === "detail"}
        actions={
          // Outside the <form> (Modal footer), so tied to it with form={id}.
          // Keys: the first button (red Delete… / grey Cancel) shares one key, so the
          // same node stays focused when a keyboard user switches views; its
          // short colour fade between the two is fine. The
          // main buttons get their own keys, so React never turns the primary
          // Save into the red Delete expense with a colour transition.
          view === "detail" ? (
            <>
              <Button
                key="switch-view"
                variant="danger-soft"
                className="sm:mr-auto"
                onClick={() => {
                  setDeleteFrom("detail");
                  setView("delete");
                }}
              >
                <TrashIcon />
                Delete…
              </Button>
              <Button
                key="edit"
                onClick={() => {
                  setBase(expense);
                  setView("edit");
                }}
              >
                <PencilIcon />
                Edit
              </Button>
            </>
          ) : view === "edit" ? (
            <>
              <Button
                key="switch-view"
                variant="danger-soft"
                className="sm:mr-auto"
                onClick={() => {
                  setDeleteFrom("edit");
                  setView("delete");
                }}
              >
                <TrashIcon />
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
                onClick={() => setView(deleteFrom)}
              >
                Cancel
              </Button>
              <Button
                key="delete"
                type="submit"
                form={deleteFormId}
                variant="danger"
                disabled={deletePending}
              >
                {deletePending ? "Deleting…" : "Delete"}
              </Button>
            </>
          )
        }
      >
        {view === "detail" ? (
          <ExpenseDetail expense={expense} />
        ) : view === "edit" ? (
          <form
            // Also starts again when a conflict moves its base: React resets
            // only the form that was sent, so one reopened since would keep
            // the old text and send it as based on the newest version.
            key={`${opened} ${versionOf(base)}`}
            ref={editFormRef}
            id={editFormId}
            action={editAction}
            className="flex flex-col gap-4"
          >
            <EditExpenseBody
              groupId={groupId}
              currency={currency}
              members={members}
              base={base}
              conflict={conflict}
              timeZone={timeZone}
              state={editState}
              showErrors={showEditErrors}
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
              {`${what} will be removed from this group and the balance. You can restore it for ${DELETED_KEEP_DAYS} days.`}
            </p>
            <input type="hidden" name="groupId" value={groupId} />
            <input type="hidden" name="expenseId" value={expense.id} />
          </form>
        )}
      </Modal>
    </>
  );
}

/**
 * The detail view's body (the Modal title is the description): the date,
 * the amount, chips for who paid and how it is split, then "Who owes what":
 * each sharing person's initials, name, note (exact) or share count
 * (shares), their part, and under it "owes <payer>"; the payer's line says
 * what they get back ("gets back 666 MMK"), or "paid" when it was all theirs.
 */
export function ExpenseDetail({ expense }: { expense: Expense }) {
  const { payer } = expense;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-sm font-medium text-muted">
          <time dateTime={expense.date}>
            {formatCalendarDate(expense.date)}
          </time>
        </p>
        <p className="text-4xl font-semibold tabular-nums [overflow-wrap:anywhere]">
          {formatAmount(expense.amount)}{" "}
          <span className="text-lg font-medium text-muted">
            {expense.amount.currency}
          </span>
        </p>
        <p className="flex flex-wrap justify-center gap-2">
          <span className="max-w-full min-w-0 rounded-full bg-owed-subtle px-3 py-1 text-xs font-semibold break-words text-owed">
            Paid by {payer.name}
          </span>
          <span className="rounded-full bg-field px-3 py-1 text-xs font-semibold">
            {splitLong(expense)}
          </span>
        </p>
      </div>
      <section className="flex flex-col gap-1 border-t border-border pt-4">
        <h3 className="font-semibold">Who owes what</h3>
        <ul className="flex flex-col divide-y divide-border">
          {personShares(expense).map(({ member, share, detail }) => (
            <li key={member.id} className="flex items-center gap-3 py-2">
              <span aria-hidden="true">
                {/* Tinted like Who pays whom: the payer green, the rest clay. */}
                <Initials
                  name={member.name}
                  tone={member.id === payer.id ? "owed" : "owe"}
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium break-words">{member.name}</span>
                {detail && (
                  <span className="text-xs break-words text-muted">
                    {detail}
                  </span>
                )}
              </span>
              <span className="flex max-w-[50%] min-w-0 flex-col items-end text-right">
                <AmountText money={share} className="font-semibold" />
                <span
                  className={cx(
                    "text-xs font-medium break-words",
                    member.id === payer.id ? "text-owed" : "text-owe",
                  )}
                >
                  {member.id === payer.id
                    ? payerLine(expense.amount, share)
                    : `owes ${payer.name}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** The payer's line under their part: what the others owe them for this. */
function payerLine(total: Money, share: Money): string {
  const back = subtractMoney(total, share);
  return isZero(back) ? "paid" : `gets back ${formatMoney(back)}`;
}

/**
 * "Not saved yet": what someone else changed while the form was open, old to
 * new. Without `conflict` (the refreshed expense is not here yet), no list.
 * Amber, not red: nothing the user typed is wrong.
 */
function ConflictNotice({ conflict }: { conflict: EditConflict | null }) {
  const lines = conflict ? conflictLines(conflict) : [];
  const noticeRef = useRef<HTMLDivElement>(null);
  // The form started again with this notice, so a save sent with Enter lost
  // the field it was typed in: keep the keyboard in the dialog.
  useEffect(() => {
    if (document.activeElement === document.body) {
      noticeRef.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <div
      ref={noticeRef}
      tabIndex={-1}
      role="alert"
      className="flex flex-col gap-2 rounded-md bg-warning-subtle px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <p className="font-semibold text-warning">
        Not saved yet: this expense was changed since you opened it
      </p>
      {lines.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
          {lines.map(({ label, change, kept }) => (
            <Fragment key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className="min-w-0 break-words">
                <span className="font-semibold tabular-nums">{change}</span>
                {kept && <span className="block text-muted">{kept}</span>}
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      <p>Check the form, then save again.</p>
    </div>
  );
}

export type EditExpenseBodyProps = Omit<ExpenseItemProps, "expense"> & {
  /** The expense the form starts from: as saved when Edit was pressed. */
  base: Expense;
  /** What changed since then, when the last save was refused for it. */
  conflict: EditConflict | null;
  /** The browser's time zone ("" on the server), posted with the edit. */
  timeZone: string;
  state: EditExpenseFormState;
  /** False once the user closed the Modal on this state's errors. */
  showErrors: boolean;
};

/**
 * The edit view's form body: its error alert (or what someone else changed),
 * the hidden ids, version and time zone, and the expense fields.
 */
export function EditExpenseBody({
  groupId,
  currency,
  members,
  base,
  conflict,
  timeZone,
  state,
  showErrors,
}: EditExpenseBodyProps) {
  const outdated = showErrors && state.error?.code === "CONFLICT";
  const topError = showErrors ? editExpenseFormError(state) : undefined;
  // After a conflict: what the user changed, over the expense as saved now.
  // While another failed save is on screen: what the user typed. Otherwise
  // (first open, after a save, after Close, which discards an unsaved edit):
  // the expense as saved when Edit was pressed, never state from mount time,
  // which another tab may have outdated.
  const values =
    outdated && conflict
      ? mergeEdit(conflict)
      : state.error && showErrors
        ? state.values
        : initialEditExpenseFormState(groupId, base).values;
  return (
    <>
      {outdated && <ConflictNotice conflict={conflict} />}
      {topError && !outdated && (
        <p role="alert" className={ALERT}>
          Error: {topError}
        </p>
      )}
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="expenseId" value={base.id} />
      <input type="hidden" name="basedOn" value={values.basedOn} />
      <input type="hidden" name="timeZone" value={timeZone} />
      <ExpenseFields
        currency={currency}
        members={members}
        defaults={values}
        state={state}
        error={(field) => (showErrors ? fieldError(state, field) : undefined)}
      />
    </>
  );
}
