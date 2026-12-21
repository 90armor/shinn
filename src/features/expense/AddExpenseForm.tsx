"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { PlusIcon, RepeatIcon } from "@/components/Icons";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { useToastOnSuccess } from "@/components/Toast";
import type { CurrencyCode } from "@/lib/currency";
import { fieldError } from "@/lib/formState";
import { addExpenseAction } from "./actions";
import { useBrowserTimeZone, useLocalToday } from "./browserClock";
import { ExpenseFields } from "./ExpenseFields";
import {
  addExpenseFormError,
  initialAddExpenseFormState,
  readAddExpenseForm,
  repeatExpenseFormValues,
  toAddExpenseFormState,
  type AddExpenseFormState,
  type AddExpenseFormValues,
} from "./formState";
import { repeatChoices } from "./repeatChoices";
import { RepeatList } from "./RepeatList";
import type { Expense } from "./service";

// A retry can save the expense twice, if the first request was saved and only
// its answer got lost, so this says where to look. "After": until an add goes
// through, the list on the page is the old one and can't show the copy.
const UNCONFIRMED_ADD =
  "Could not confirm this was saved. Check your connection and try again. It may already be saved, so check Expenses for a copy after you add it again. If it keeps failing, reload the page.";

type Props = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly { id: string; name: string }[];
  /**
   * The group's expenses, newest first (the Expenses list's order). Given and
   * not empty: a "Repeat…" button before Add expense lists them (one per
   * description) and opens Add expense filled in from the one picked.
   */
  repeatFrom?: readonly Expense[];
};

/**
 * "Add expense" button + Modal with the form. Closes on success, (re)opens
 * on error. With `repeatFrom`, also "Repeat…" + a Modal listing past
 * expenses: picking one opens the same form filled in from it, dated today.
 */
export function AddExpenseForm({
  groupId,
  currency,
  members,
  repeatFrom = [],
}: Props) {
  const [open, setOpen] = useState(false);
  const [repeatOpen, setRepeatOpen] = useState(false);
  // A picked expense's values, until the next submit finishes or a plain
  // Add expense starts over. Bumping formKey remounts the form, so its
  // uncontrolled fields take the new defaults.
  const [repeated, setRepeated] = useState<AddExpenseFormValues | null>(null);
  const [formKey, setFormKey] = useState(0);
  const choices = repeatChoices(repeatFrom);
  const formId = useId();
  const today = useLocalToday();
  const timeZone = useBrowserTimeZone();
  const [state, formAction, pending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(addExpenseAction, (error, formData) =>
        toAddExpenseFormState(
          { ...error, message: UNCONFIRMED_ADD },
          readAddExpenseForm(formData),
        ),
      ),
      "Expense added",
    ),
    initialAddExpenseFormState(groupId),
  );
  // useActionState returns its stored initial state object until a submit
  // finishes, so seen === state on every render before that (Strict Mode's
  // double render included). A finished submit is the only source of a new
  // object: no error -> close (never open), error -> open, even if the user
  // closed the Modal while it was pending.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setOpen(state.error !== null);
    // An error shows what was sent; a success starts blank.
    setRepeated(null);
  }
  // Same dismissal as AddMemberForm: the state the user closed the Modal on
  // keeps its errors hidden on reopen; a finished submit shows again. Only
  // the errors: the defaults below still read state, so the draft is kept.
  const [dismissed, setDismissed] = useState<AddExpenseFormState | null>(null);
  // A picked expense is a new draft: an older submit's errors don't apply.
  const showErrors = state !== dismissed && repeated === null;
  const topError = showErrors ? addExpenseFormError(state) : undefined;

  // React resets uncontrolled fields after an action; defaults come from
  // state, so a failed submit keeps what was sent and a success clears it.
  // With no error (first render or after a success) everyone shares and the
  // date is today.
  // The <dialog> stays mounted while closed, so Close/Esc keeps a draft.
  function pick(expense: Expense) {
    setRepeated(repeatExpenseFormValues(groupId, expense, today));
    setFormKey((key) => key + 1);
    setRepeatOpen(false);
    setOpen(true);
  }

  return (
    <>
      {/* Phone: Repeat… and Add expense share the row in equal halves
          (mockup D-Group); under 360px a half is too narrow for "+ Add
          expense", so Add expense takes the full width and Repeat… sits
          under it. From sm up each is as wide as its label. */}
      <div className="flex w-full gap-2 max-[359px]:flex-col sm:w-auto">
        {choices.length > 0 && (
          <Button
            variant="secondary"
            className="flex-1 max-[359px]:order-last sm:flex-none"
            // Off while an add is pending: a pick then would get that
            // submit's close or errors on the repeated draft.
            disabled={pending}
            onClick={() => setRepeatOpen(true)}
          >
            <RepeatIcon />
            Repeat…
          </Button>
        )}
        <Button
          className="flex-1 sm:flex-none"
          onClick={() => {
            // A plain Add expense starts blank after a repeat; otherwise it
            // keeps the draft the user closed.
            if (repeated !== null) {
              setRepeated(null);
              setFormKey((key) => key + 1);
            }
            setOpen(true);
          }}
        >
          <PlusIcon />
          Add expense
        </Button>
      </div>
      {choices.length > 0 && (
        <Modal
          open={repeatOpen}
          onClose={() => setRepeatOpen(false)}
          title="Repeat an expense"
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted">
              Pick one to add it again, dated today. You can change it before
              saving.
            </p>
            <RepeatList choices={choices} onPick={pick} />
          </div>
        </Modal>
      )}
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissed(state);
        }}
        title="Add expense"
        actions={
          // Outside the <form> (Modal footer), so tied to it with form={formId}.
          <Button type="submit" form={formId} disabled={pending}>
            {pending ? "Adding…" : "Add expense"}
          </Button>
        }
      >
        <form
          key={formKey}
          id={formId}
          action={formAction}
          className="flex flex-col gap-4"
        >
          {topError && (
            <p
              role="alert"
              className="rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger"
            >
              Error: {topError}
            </p>
          )}
          <input type="hidden" name="groupId" value={groupId} />
          <input type="hidden" name="timeZone" value={timeZone} />
          <ExpenseFields
            currency={currency}
            members={members}
            defaults={
              repeated ?? {
                ...state.values,
                date: state.error ? state.values.date : today,
                participantIds: state.error
                  ? state.values.participantIds
                  : members.map((member) => member.id),
              }
            }
            error={(field) =>
              showErrors ? fieldError(state, field) : undefined
            }
          />
        </form>
      </Modal>
    </>
  );
}
