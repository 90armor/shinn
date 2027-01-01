"use client";

import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type SyntheticEvent,
} from "react";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { RadioGroup } from "@/components/RadioGroup";
import { useToast } from "@/components/Toast";
import { useShowError } from "@/components/useShowError";
import { amountTyping } from "@/features/expense/amountTyping";
import { useMe } from "@/features/member/useMe";
import { CURRENCY_EXPONENT, type CurrencyCode } from "@/lib/currency";
import { fieldError, formError } from "@/lib/formState";
import { formatAmount, formatMoney, parseAmount } from "@/lib/money";
import { settleAction } from "./actions";
import {
  readSettleForm,
  toAmountFieldValue,
  toSettleFormState,
  type SettleFormState,
} from "./formState";
import {
  draftKey,
  leftToPay,
  lineKey,
  startLineKey,
  type PartPaymentLine,
} from "./partPayment";
import { showSettleToast } from "./SettleForm";
import { useSettleLines } from "./SettleLines";

export type PartPaymentFormProps = {
  groupId: string;
  currency: CurrencyCode;
  /** The who-pays-whom lines; none: no button. */
  lines: readonly PartPaymentLine[];
};

/**
 * "Paid only part of it…" under the who-pays-whom lines, and its dialog: which
 * line, how much of it was paid, and what is then left. Saves like Mark as
 * paid (settleAction, the same toast), with the line's amount as the limit.
 * One for the whole card: a second button on each line has no room on a phone
 * (docs/decisions/balance-settle.md › Part payments).
 */
export function PartPaymentForm({
  groupId,
  currency,
  lines,
}: PartPaymentFormProps) {
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [me] = useMe(groupId);
  const start = startLineKey(me, lines);
  // The line picked here, null until then.
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  // Another value: a new, blank form.
  const [formKey, setFormKey] = useState(0);
  const line = lines.find((one) => lineKey(one) === (picked ?? start));

  const showToast = useToast();
  const [state, formAction, pending] = useActionState(
    async (previous: SettleFormState, formData: FormData) => {
      const values = readSettleForm(formData);
      const next = await keepFormOnFailure(settleAction, (error) =>
        toSettleFormState(error, values),
      )(previous, formData);
      const paid = parseAmount(values.amount, currency);
      // Also when a payment between the two had changed: not saved, and the
      // toast says so, as for Mark as paid.
      if (next.error === null && line && paid.ok) {
        showSettleToast(next, { ...line, amount: paid.value }, showToast);
      }
      return next;
    },
    initialState(groupId),
  );
  const formRef = useShowError(state);

  function startOver() {
    setPicked(null);
    setTyped("");
    setFormKey((key) => key + 1);
  }

  // As AddExpenseForm: a finished submit closes the dialog, or opens it again
  // on an error, even if it was closed meanwhile.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    setOpen(state.error !== null);
    if (state.error === null) startOver();
  }
  const [dismissed, setDismissed] = useState<SettleFormState | null>(null);
  // The state the line was picked on, and the amount typed on, last.
  const [pickedOn, setPickedOn] = useState<SettleFormState | null>(null);
  const [typedOn, setTypedOn] = useState<SettleFormState | null>(null);
  // A draft is for the lines it was typed over. Once one is paid or changes
  // (or this device's user does), it could go to another person's line, or
  // record again what a friend has just recorded: it starts over.
  const linesKey = draftKey(start, lines);
  const [seenLines, setSeenLines] = useState(linesKey);
  if (linesKey !== seenLines) {
    setSeenLines(linesKey);
    startOver();
    // Its error goes too, but never one that arrives with the change.
    if (state === seen) setDismissed(state);
    if (lines.length === 0) setOpen(false);
  }
  // What the user closed the dialog on is not shown again; the draft stays.
  const shown = state !== dismissed ? state : initialState(groupId);
  // With one line there are no pills to hold an error about its members.
  const topError = formError(
    shown,
    lines.length === 1 ? ["amount"] : ["fromId", "toId", "amount"],
  );

  // An error shows until what it was about is changed, as in ExpenseFields, and
  // one that arrives with the change of the lines still shows. The line counts
  // for an amount that can be read: what is wrong then is its limit.
  const { values } = shown;
  const isOtherLine =
    pickedOn === state &&
    ((line?.from.id ?? "") !== values.fromId ||
      (line?.to.id ?? "") !== values.toId);
  const isOtherAmount = typedOn === state && typed !== values.amount;
  const sentAmount = parseAmount(values.amount, currency);
  const isOverLimit = sentAmount.ok && sentAmount.value.amount > 0n;
  const lineError = isOtherLine
    ? undefined
    : (fieldError(shown, "fromId") ?? fieldError(shown, "toId"));
  const amountError =
    isOtherAmount || (isOtherLine && isOverLimit)
      ? undefined
      : fieldError(shown, "amount");

  // Paying the last line takes the opener away, and the focus with it.
  const { heading } = useSettleLines();
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) {
      heading.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, heading]);

  const readTyped = ({ target }: SyntheticEvent) => {
    if (target instanceof HTMLInputElement && target.name === "amount") {
      setTyped(target.value);
      setTypedOn(state);
    }
  };

  return (
    <>
      {lines.length > 0 && (
        <Button
          variant="ghost"
          className="-mt-3 -mb-2 w-full"
          onClick={() => setOpen(true)}
        >
          Paid only part of it…
        </Button>
      )}
      <Modal
        lazy
        open={open}
        onClose={() => {
          setOpen(false);
          setDismissed(state);
        }}
        title="Record a part payment"
        actions={
          <Button type="submit" form={formId} disabled={pending}>
            {pending ? "Saving…" : "Save payment"}
          </Button>
        }
      >
        <form
          key={formKey}
          ref={formRef}
          id={formId}
          action={formAction}
          // onClick and onInput, not onChange: React misses one on a radio
          // after the form's reset, and on a key amountTyping rewrites.
          onClick={({ target }) => {
            if (target instanceof HTMLInputElement && target.name === "line") {
              setPicked(target.value);
              setPickedOn(state);
            }
          }}
          onInput={readTyped}
          onCompositionEnd={readTyped}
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
          <input type="hidden" name="fromId" value={line?.from.id ?? ""} />
          <input type="hidden" name="toId" value={line?.to.id ?? ""} />
          <input
            type="hidden"
            name="lastPaymentId"
            value={line?.lastPaymentId ?? ""}
          />
          <input
            type="hidden"
            name="lineAmount"
            value={line ? toAmountFieldValue(line.amount) : ""}
          />
          {lines.length === 1 ? (
            <p className="break-words">
              {`${lines[0].from.name} pays ${lines[0].to.name}`}
            </p>
          ) : (
            <RadioGroup
              // A new default does not check a radio already on the page, and
              // `start` arrives after hydration.
              key={start}
              label="Who paid?"
              name="line"
              appearance="pills"
              options={lines.map((one) => ({
                value: lineKey(one),
                label: `${one.from.name} → ${one.to.name}`,
              }))}
              defaultValue={line && lineKey(line)}
              error={lineError}
            />
          )}
          <Input
            ref={amountTyping}
            label={`Amount paid (${currency})`}
            name="amount"
            inputMode={
              CURRENCY_EXPONENT[currency] === 0 ? "numeric" : "decimal"
            }
            autoComplete="off"
            placeholder={formatAmount({ amount: 0n, currency })}
            // What was typed stays through the form's reset after an error.
            defaultValue={typed}
            error={amountError}
            large
          />
          {line && (
            <dl className="flex flex-col gap-2 border-t border-border pt-4 tabular-nums">
              <div className="flex flex-wrap justify-between gap-x-3 text-muted">
                <dt>To pay</dt>
                <dd className="ml-auto">{formatMoney(line.amount)}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-3 font-semibold">
                <dt>Left after this</dt>
                <dd className="ml-auto">{leftToPay(line.amount, typed)}</dd>
              </div>
            </dl>
          )}
        </form>
      </Modal>
    </>
  );
}

function initialState(groupId: string): SettleFormState {
  return {
    error: null,
    values: {
      groupId,
      fromId: "",
      toId: "",
      amount: "",
      lastPaymentId: "",
      lineAmount: "",
    },
  };
}
