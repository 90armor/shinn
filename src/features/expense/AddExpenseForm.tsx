"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/Button";
import { PlusIcon, RepeatIcon } from "@/components/Icons";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { useToastOnSuccess } from "@/components/Toast";
import { useShowError } from "@/components/useShowError";
import { useMe } from "@/features/member/useMe";
import type { CurrencyCode } from "@/lib/currency";
import { cx } from "@/lib/cx";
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
import { paidByPreset } from "./paidBy";
import { repeatChoices } from "./repeatChoices";
import { RepeatList } from "./RepeatList";
import type { Expense } from "./service";

// A retry can save the expense twice, if the first request was saved and only
// its answer got lost. "Then": the list on the page shows a copy only once an
// add has gone through.
const ADD_CONNECTION_ERROR =
  "Connection problem. Try again, then check it wasn't added twice. If it keeps failing, reload the page.";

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
  /**
   * Below md the buttons are a fixed bar at the bottom of the screen, like the
   * home page's "+ New group"; the page keeps room for it. Moved by CSS, so
   * there is one Add expense and one draft. They keep their place in the Tab
   * order.
   */
  phoneBar?: boolean;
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
  phoneBar = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [repeatOpen, setRepeatOpen] = useState(false);
  // A picked expense's values, until the next submit finishes or a plain
  // Add expense starts over. Bumping formKey remounts the form, so its
  // uncontrolled fields take the new defaults.
  const [repeated, setRepeated] = useState<AddExpenseFormValues | null>(null);
  const [formKey, setFormKey] = useState(0);
  // Paid by starts on this device's user. Once a payer is picked, it stays in
  // the draft whatever "Who are you?" says later; a finished submit or another
  // draft forgets it.
  const [me] = useMe(groupId);
  const preset = paidByPreset(me, members);
  const [pickedPayer, setPickedPayer] = useState<string | null>(null);
  const choices = repeatChoices(repeatFrom);
  const formId = useId();
  const today = useLocalToday();
  const timeZone = useBrowserTimeZone();
  const [state, formAction, pending] = useActionState(
    useToastOnSuccess(
      keepFormOnFailure(addExpenseAction, (error, formData) =>
        toAddExpenseFormState(
          { ...error, message: ADD_CONNECTION_ERROR },
          readAddExpenseForm(formData),
        ),
      ),
      "Expense added",
    ),
    initialAddExpenseFormState(groupId),
  );
  const formRef = useShowError(state);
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
    setPickedPayer(null);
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
  // With no error (first render or after a success) everyone shares, the date
  // is today and Paid by is the preset.
  // The <dialog> stays mounted while closed, so Close/Esc keeps a draft.
  function pick(expense: Expense) {
    setRepeated(repeatExpenseFormValues(groupId, expense, today));
    setPickedPayer(null);
    setFormKey((key) => key + 1);
    setRepeatOpen(false);
    setOpen(true);
  }

  const defaults = repeated ?? {
    ...state.values,
    payerId: state.error ? state.values.payerId : preset,
    date: state.error ? state.values.date : today,
    participantIds: state.error
      ? state.values.participantIds
      : members.map((member) => member.id),
  };

  return (
    <>
      {/* On phones Add expense takes the width that Repeat… (as wide as its
          words) leaves; else each is as wide as its label. */}
      <div
        data-bottom-bar={phoneBar ? "" : undefined}
        className={cx(
          "flex gap-2",
          phoneBar
            ? "max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-10 max-md:border-t max-md:border-border max-md:bg-paper max-md:pr-[max(1rem,var(--edge-right))] max-md:pl-[max(1rem,var(--edge-left))] max-md:pt-3 max-md:pb-(--bottom-gap)"
            : "w-full sm:w-auto",
        )}
      >
        {choices.length > 0 && (
          <Button
            variant="secondary"
            className={cx("flex-none", phoneBar && "max-md:min-h-12")}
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
          className={
            phoneBar
              ? "flex-1 max-md:min-h-12 md:flex-none"
              : "flex-1 sm:flex-none"
          }
          onClick={() => {
            // A plain Add expense starts blank after a repeat; otherwise it
            // keeps the draft the user closed.
            if (repeated !== null) {
              setRepeated(null);
              setPickedPayer(null);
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
          lazy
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
          ref={formRef}
          id={formId}
          action={formAction}
          // Not onChange: a tap on the preset itself is a pick too, and after the
          // form's reset React misses one on the radio checked before it. The
          // arrow keys click as well.
          onClick={({ target }) => {
            if (target instanceof HTMLInputElement && target.name === "payerId")
              setPickedPayer(target.value);
          }}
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
            defaults={{
              ...defaults,
              payerId: pickedPayer ?? defaults.payerId,
            }}
            paidByPreset={preset}
            error={(field) =>
              showErrors ? fieldError(state, field) : undefined
            }
          />
        </form>
      </Modal>
    </>
  );
}
