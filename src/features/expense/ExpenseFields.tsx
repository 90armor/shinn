import { useId } from "react";
import { CheckboxGroup } from "@/components/CheckboxGroup";
import { DatePicker } from "@/components/DatePicker";
import { fieldInputClassName, Input } from "@/components/Input";
import { RadioGroup } from "@/components/RadioGroup";
import { SegmentedControl } from "@/components/SegmentedControl";
import { CURRENCY_EXPONENT, type CurrencyCode } from "@/lib/currency";
import { cx } from "@/lib/cx";
import {
  amountMaxMinorUnits,
  DESCRIPTION_MAX_LENGTH,
  EXPENSE_DATE_MAX_YEARS_BACK,
  SHARES_MAX,
  SPLIT_NOTE_MAX_LENGTH,
} from "@/lib/limits";
import { formatAmount } from "@/lib/money";
import type { ExpenseSplit } from "@/lib/split";
import { subtractYears } from "@/lib/time";
import { amountTyping } from "./amountTyping";
import { useLocalToday } from "./browserClock";
import {
  splitRowField,
  splitRowValue,
  type AddExpenseField,
  type SplitRowList,
} from "./formState";

const SPLIT_OPTIONS: readonly {
  value: ExpenseSplit["mode"];
  label: string;
}[] = [
  { value: "equal", label: "Equally" },
  { value: "exact", label: "Exact amounts" },
  { value: "shares", label: "Shares" },
];

/**
 * Shown only while the Split segment (a radio) for `mode` is checked: CSS :has() on the
 * group/split wrapper, so it works before hydration and after React's form
 * reset (no client state). Hidden sections still post their inputs; the
 * server reads only the lists of the mode that was sent.
 */
const SHOWN_WHEN = {
  equal: "hidden group-has-[[name=splitMode][value=equal]:checked]/split:block",
  exact: "hidden group-has-[[name=splitMode][value=exact]:checked]/split:flex",
  shares:
    "hidden group-has-[[name=splitMode][value=shares]:checked]/split:flex",
} as const;

type Props = {
  currency: CurrencyCode;
  members: readonly { id: string; name: string }[];
  /** Defaults for the uncontrolled fields (React resets them after an action). */
  defaults: {
    amount: string;
    description: string;
    /** "YYYY-MM-DD", or blank before AddExpenseForm knows the browser's today. */
    date: string;
    payerId: string;
    participantIds: readonly string[];
    /** "equal" | "exact" | "shares"; blank (a forged post) shows Equally. */
    splitMode: string;
    /** The rows as sent or saved: matched to members by id (splitRowValue). */
    splitMemberIds: readonly string[];
    exactAmounts: readonly string[];
    exactNotes: readonly string[];
    shareCounts: readonly string[];
  };
  /** The field's error, or undefined (already hidden after a dismissed Modal). */
  error: (field: AddExpenseField) => string | undefined;
};

/** The visible fields of an expense, shared by the Add and Edit forms. */
export function ExpenseFields({ currency, members, defaults, error }: Props) {
  // The calendar's range, in the browser's time zone, as the server checks it
  // (schema.ts). "" before hydration: no bounds then, the calendar is closed.
  const today = useLocalToday();
  const options = members.map((member) => ({
    value: member.id,
    label: member.name,
  }));
  const maxAmount = formatAmount({
    amount: amountMaxMinorUnits(currency),
    currency,
  });
  // MMK and KHR are whole units: a number pad with no decimal point.
  const wholeUnits = CURRENCY_EXPONENT[currency] === 0;
  const amountError = error("amount");
  // "0" / "0.00": a placeholder, not a sample amount that looks typed in.
  const example = formatAmount({ amount: 0n, currency });

  return (
    <>
      {/* Amount | Date side by side, as in the mockup (C-Expense), on
          phones too; the calendar opens across both (rightOfPair). */}
      <div className="grid grid-cols-2 items-start gap-3">
        <Input
          ref={amountTyping}
          label={`Amount (${currency})`}
          name="amount"
          inputMode={wholeUnits ? "numeric" : "decimal"}
          autoComplete="off"
          placeholder={example}
          // The rule shows only with an error: the field is plain until then.
          hint={
            amountError === undefined
              ? undefined
              : wholeUnits
                ? `Whole numbers only, at most ${maxAmount}`
                : `Up to 2 decimal places, at most ${maxAmount}`
          }
          defaultValue={defaults.amount}
          error={amountError}
          large
        />
        {/* Our own calendar (the browser's date input is hard to use); it
            posts "YYYY-MM-DD". */}
        <DatePicker
          label="Date"
          name="date"
          defaultValue={defaults.date}
          today={today}
          min={
            today
              ? subtractYears(today, EXPENSE_DATE_MAX_YEARS_BACK)
              : undefined
          }
          max={today || undefined}
          error={error("date")}
          rightOfPair
        />
      </div>
      <Input
        label="Description (optional)"
        name="description"
        autoComplete="off"
        placeholder="Dinner"
        maxLength={DESCRIPTION_MAX_LENGTH}
        hint={`Up to ${DESCRIPTION_MAX_LENGTH} characters`}
        defaultValue={defaults.description}
        error={error("description")}
      />
      <RadioGroup
        label="Paid by"
        name="payerId"
        appearance="pills"
        options={options}
        defaultValue={defaults.payerId}
        error={error("payerId")}
      />
      <div className="group/split flex flex-col gap-4">
        {/* One bar of three segments (equal from sm; on a phone sized to
            their words); labels never wrap, so it stays one row at 320px. */}
        <SegmentedControl
          label="Split"
          name="splitMode"
          compact
          options={SPLIT_OPTIONS}
          defaultValue={
            SPLIT_OPTIONS.some((option) => option.value === defaults.splitMode)
              ? defaults.splitMode
              : "equal"
          }
          error={error("splitMode")}
        />
        {/* One hidden id per member, in member order: the exact and shares
            rows below are in the same order. */}
        {members.map((member) => (
          <input
            key={member.id}
            type="hidden"
            name="splitMemberIds"
            value={member.id}
          />
        ))}
        <div className={SHOWN_WHEN.equal}>
          <CheckboxGroup
            label="Shared by"
            name="participantIds"
            appearance="pills"
            options={options}
            defaultValues={defaults.participantIds}
            hint="Split equally between everyone checked."
            error={error("participantIds")}
          />
        </div>
        <SplitRows
          list="exactAmounts"
          legend="Exact amounts"
          hint={`Each person's amount in ${currency}, and what they had if you like (up to ${SPLIT_NOTE_MAX_LENGTH} characters). Leave blank for anyone not sharing. The amounts must add up to the total.`}
          inputMode={wholeUnits ? "numeric" : "decimal"}
          className={SHOWN_WHEN.exact}
          members={members}
          defaults={defaults}
          error={error}
        />
        <SplitRows
          list="shareCounts"
          legend="Shares"
          hint={`A whole number from 1 to ${SHARES_MAX} for each person, e.g. 2 and 1 for two thirds and one third. Leave blank for anyone not sharing.`}
          inputMode="numeric"
          className={SHOWN_WHEN.shares}
          members={members}
          defaults={defaults}
          error={error}
        />
      </div>
    </>
  );
}

type SplitRowsProps = Pick<Props, "members" | "defaults" | "error"> & {
  list: Exclude<SplitRowList, "exactNotes">;
  legend: string;
  hint: string;
  inputMode: "numeric" | "decimal";
  className: string;
};

/**
 * One input per member for exact amounts or shares, labelled with the
 * member's name; the legend tells the two sections' inputs apart. Exact rows
 * also have an optional "What?" note beside the amount (ExactRow). Each row's
 * value and error are found by member id in what was sent or saved. The
 * section's own error (none filled, too many people, a wrong sum) shows below.
 */
function SplitRows({
  list,
  legend,
  hint,
  inputMode,
  className,
  members,
  defaults,
  error,
}: SplitRowsProps) {
  const id = useId();
  const legendId = `${id}-legend`;
  const hintId = `${id}-hint`;
  const sectionError = error(list);
  const errorId = sectionError ? `${id}-error` : undefined;
  return (
    <fieldset
      aria-labelledby={legendId}
      aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
      // min-w-0: a fieldset defaults to min-inline-size: min-content.
      className={cx("min-w-0 flex-col gap-3", className)}
    >
      <legend id={legendId} className="mb-1.5 text-sm font-medium text-ink">
        {legend}
      </legend>
      <p id={hintId} className="text-sm text-muted">
        {hint}
      </p>
      {members.map((member) => {
        if (list === "exactAmounts") {
          return (
            <ExactRow
              key={member.id}
              member={member}
              inputMode={inputMode}
              defaults={defaults}
              error={error}
            />
          );
        }
        const rowField = splitRowField(defaults, list, member.id);
        return (
          // break-words is inherited: a long name wraps in Input's label.
          <div key={member.id} className="min-w-0 break-words">
            <Input
              // For Burmese digits: a share is too small for commas.
              ref={amountTyping}
              label={member.name}
              name={list}
              inputMode={inputMode}
              autoComplete="off"
              defaultValue={splitRowValue(defaults, list, member.id)}
              error={rowField ? error(rowField) : undefined}
            />
          </div>
        );
      })}
      {sectionError && (
        <p id={errorId} className="text-sm font-medium text-danger">
          Error: {sectionError}
        </p>
      )}
    </fieldset>
  );
}

type ExactRowProps = Pick<Props, "defaults" | "error"> & {
  member: { id: string; name: string };
  inputMode: "numeric" | "decimal";
};

/**
 * One exact row, as in the mockup: the member's name (the amount's label),
 * then the optional note and the amount side by side. The note posts in
 * exactNotes, in member order like the amounts.
 */
function ExactRow({ member, inputMode, defaults, error }: ExactRowProps) {
  const id = useId();
  const amountId = `${id}-amount`;
  const amountField = splitRowField(defaults, "exactAmounts", member.id);
  const noteField = splitRowField(defaults, "exactNotes", member.id);
  const amountError = amountField ? error(amountField) : undefined;
  const noteError = noteField ? error(noteField) : undefined;
  const amountErrorId = amountError ? `${id}-amount-error` : undefined;
  const noteErrorId = noteError ? `${id}-note-error` : undefined;
  return (
    // break-words is inherited: a long name wraps in the label.
    <div className="min-w-0 break-words">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={amountId} className="text-sm font-medium text-ink">
          {member.name}
        </label>
        <div className="flex gap-2">
          <input
            name="exactNotes"
            aria-label={`What ${member.name} had (optional)`}
            placeholder="What? (optional)"
            autoComplete="off"
            maxLength={SPLIT_NOTE_MAX_LENGTH}
            defaultValue={splitRowValue(defaults, "exactNotes", member.id)}
            aria-describedby={noteErrorId}
            aria-invalid={noteError ? true : undefined}
            className={cx(
              fieldInputClassName(Boolean(noteError)),
              "min-w-0 flex-1",
            )}
          />
          <input
            ref={amountTyping}
            id={amountId}
            name="exactAmounts"
            inputMode={inputMode}
            autoComplete="off"
            defaultValue={splitRowValue(defaults, "exactAmounts", member.id)}
            aria-describedby={amountErrorId}
            aria-invalid={amountError ? true : undefined}
            className={cx(
              fieldInputClassName(Boolean(amountError)),
              "w-28 min-w-0",
            )}
          />
        </div>
        {noteError && (
          <p id={noteErrorId} className="text-sm font-medium text-danger">
            Error: {noteError}
          </p>
        )}
        {amountError && (
          <p id={amountErrorId} className="text-sm font-medium text-danger">
            Error: {amountError}
          </p>
        )}
      </div>
    </div>
  );
}
