"use client";

import {
  createContext,
  useActionState,
  useContext,
  useId,
  useState,
  type ReactNode,
} from "react";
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
  withExpenseId,
  type AddExpenseFormState,
  type AddExpenseFormValues,
} from "./formState";
import { paidByPreset } from "./paidBy";
import { repeatChoices } from "./repeatChoices";
import { RepeatList } from "./RepeatList";
import type { Expense } from "./service";

type Props = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly { id: string; name: string }[];
  /**
   * The group's expenses, newest first (the Expenses list's order). Given and
   * not empty: RepeatButton lists them (one per
   * description) and opens Add expense filled in from the one picked.
   */
  repeatFrom?: readonly Expense[];
  /** The page, with AddExpenseButton and RepeatButton anywhere in it. */
  children?: ReactNode;
};

type Openers = {
  /** Null: nothing to repeat. */
  repeat: (() => void) | null;
  add: () => void;
  pending: boolean;
};

const OpenersContext = createContext<Openers | null>(null);

function useOpeners(): Openers {
  const openers = useContext(OpenersContext);
  if (!openers) throw new Error("Not inside AddExpenseForm");
  return openers;
}

/**
 * Opens the group's one Add expense form. `round`: the phone's "+" beside the
 * bottom tabs (GroupTabs).
 */
export function AddExpenseButton({
  round = false,
  className,
}: {
  round?: boolean;
  className?: string;
}) {
  const { add } = useOpeners();
  return round ? (
    <button
      type="button"
      aria-label="Add expense"
      title="Add expense"
      onClick={add}
      className={cx(
        "grid size-13 shrink-0 place-items-center rounded-full bg-primary text-on-primary shadow-float hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&>svg]:size-6",
        className,
      )}
    >
      <PlusIcon />
    </button>
  ) : (
    <Button className={className} onClick={add}>
      <PlusIcon />
      Add expense
    </Button>
  );
}

/** "Repeat…": lists past expenses to add again; nothing without any. */
export function RepeatButton({ className }: { className?: string }) {
  const { repeat, pending } = useOpeners();
  if (!repeat) return null;
  return (
    <Button
      variant="secondary"
      className={className}
      // Off while an add is pending: a pick then would get that
      // submit's close or errors on the repeated draft.
      disabled={pending}
      onClick={repeat}
    >
      <RepeatIcon />
      Repeat…
    </Button>
  );
}

/**
 * The group's one Add expense: the Modal with the form, and `children`, whose
 * AddExpenseButton and RepeatButton open it, so every button shares one draft.
 * It stands around the page, not in a card: a dialog inside a card or tab that
 * is hidden would be drawn nowhere. Closes on success, (re)opens on error.
 * With `repeatFrom`, also a Modal listing past expenses: picking one opens the
 * same form filled in from it, dated today.
 */
export function AddExpenseForm({
  groupId,
  currency,
  members,
  repeatFrom = [],
  children,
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
  // Its Modal goes with the last expense; it must not come back open.
  if (repeatOpen && choices.length === 0) setRepeatOpen(false);
  const formId = useId();
  const today = useLocalToday();
  const timeZone = useBrowserTimeZone();
  const [state, formAction, pending] = useActionState(
    useToastOnSuccess(
      withExpenseId(
        keepFormOnFailure(addExpenseAction, (error, formData) =>
          toAddExpenseFormState(error, readAddExpenseForm(formData)),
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

  const openers: Openers = {
    repeat: choices.length > 0 ? () => setRepeatOpen(true) : null,
    add: () => {
      // A plain Add expense starts blank after a repeat; otherwise it
      // keeps the draft the user closed.
      if (repeated !== null) {
        setRepeated(null);
        setPickedPayer(null);
        setFormKey((key) => key + 1);
      }
      setOpen(true);
    },
    pending,
  };

  return (
    <OpenersContext value={openers}>
      {children}
      {choices.length > 0 && (
        <Modal
          lazy
          open={repeatOpen}
          onClose={() => setRepeatOpen(false)}
          title="Repeat an expense"
          pullUp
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
          <input type="hidden" name="expenseId" value={defaults.expenseId} />
          <input type="hidden" name="timeZone" value={timeZone} />
          <ExpenseFields
            currency={currency}
            members={members}
            defaults={{
              ...defaults,
              payerId: pickedPayer ?? defaults.payerId,
            }}
            paidByPreset={preset}
            state={state}
            error={(field) =>
              // A payer picked since is in `defaults`, so ExpenseFields can't
              // tell that the Paid by error is out of date.
              showErrors &&
              !(
                field === "payerId" &&
                pickedPayer !== null &&
                pickedPayer !== state.values.payerId
              )
                ? fieldError(state, field)
                : undefined
            }
          />
        </form>
      </Modal>
    </OpenersContext>
  );
}
