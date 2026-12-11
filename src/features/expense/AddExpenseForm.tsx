"use client";

import { useActionState, useId, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { CurrencyCode } from "@/lib/currency";
import { fieldError } from "@/lib/formState";
import { toLocalIsoDate } from "@/lib/time";
import { addExpenseAction } from "./actions";
import { ExpenseFields } from "./ExpenseFields";
import {
  addExpenseFormError,
  initialAddExpenseFormState,
  type AddExpenseFormState,
} from "./formState";

const noSubscribe = () => () => {};

/**
 * Today in the browser's time zone ("YYYY-MM-DD"). The server runs in UTC and
 * cannot know it, so the server render (and hydration) gets "" and the
 * browser renders again with its local day. The date input is uncontrolled
 * and not yet edited then, so it shows the new defaultValue.
 */
function useLocalToday(): string {
  return useSyncExternalStore(
    noSubscribe,
    () => toLocalIsoDate(new Date()),
    () => "",
  );
}

type Props = {
  groupId: string;
  currency: CurrencyCode;
  members: readonly { id: string; name: string }[];
};

/** "Add expense" button + Modal with the form. Closes on success, (re)opens on error. */
export function AddExpenseForm({ groupId, currency, members }: Props) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const today = useLocalToday();
  const [state, formAction, pending] = useActionState(
    addExpenseAction,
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
  }
  // Same dismissal as AddMemberForm: the state the user closed the Modal on
  // keeps its errors hidden on reopen; a finished submit shows again. Only
  // the errors: the defaults below still read state, so the draft is kept.
  const [dismissed, setDismissed] = useState<AddExpenseFormState | null>(null);
  const showErrors = state !== dismissed;
  const topError = showErrors ? addExpenseFormError(state) : undefined;

  // React resets uncontrolled fields after an action; defaults come from
  // state, so a failed submit keeps what was sent and a success clears it.
  // With no error (first render or after a success) everyone shares and the
  // date is today.
  // The <dialog> stays mounted while closed, so Close/Esc keeps a draft.
  return (
    <>
      <Button onClick={() => setOpen(true)}>Add expense</Button>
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
        <form id={formId} action={formAction} className="flex flex-col gap-4">
          {topError && (
            <p
              role="alert"
              className="rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger"
            >
              Error: {topError}
            </p>
          )}
          <input type="hidden" name="groupId" value={groupId} />
          <ExpenseFields
            currency={currency}
            members={members}
            defaults={{
              ...state.values,
              date: state.error ? state.values.date : today,
              participantIds: state.error
                ? state.values.participantIds
                : members.map((member) => member.id),
            }}
            error={(field) =>
              showErrors ? fieldError(state, field) : undefined
            }
          />
        </form>
      </Modal>
    </>
  );
}
