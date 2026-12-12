import { useId } from "react";
import { CheckboxGroup } from "@/components/CheckboxGroup";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/Input";
import { RadioGroup } from "@/components/RadioGroup";
import { CURRENCY_EXPONENT, type CurrencyCode } from "@/lib/currency";
import { cx } from "@/lib/cx";
import {
  amountMaxMinorUnits,
  DESCRIPTION_MAX_LENGTH,
  EXPENSE_DATE_MAX_YEARS_BACK,
  SHARES_MAX,
} from "@/lib/limits";
import { formatAmount } from "@/lib/money";
import type { ExpenseSplit } from "@/lib/split";
import { subtractYears } from "@/lib/time";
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
 * Shown only while the Split radio for `mode` is checked: CSS :has() on the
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
  const example = formatAmount({
    amount: 1000n * 10n ** BigInt(CURRENCY_EXPONENT[currency]),
    currency,
  });

  return (
    <>
      <Input
        label={`Amount (${currency})`}
        name="amount"
        inputMode={wholeUnits ? "numeric" : "decimal"}
        autoComplete="off"
        placeholder={example}
        hint={
          wholeUnits
            ? `Whole numbers only, at most ${maxAmount}`
            : `Up to 2 decimal places, at most ${maxAmount}`
        }
        defaultValue={defaults.amount}
        error={error("amount")}
      />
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
      {/* Our own calendar (the browser's date input is hard to use); it
          posts "YYYY-MM-DD". */}
      <DatePicker
        label="Date"
        name="date"
        defaultValue={defaults.date}
        today={today}
        min={
          today ? subtractYears(today, EXPENSE_DATE_MAX_YEARS_BACK) : undefined
        }
        max={today || undefined}
        error={error("date")}
      />
      <RadioGroup
        label="Paid by"
        name="payerId"
        options={options}
        defaultValue={defaults.payerId}
        error={error("payerId")}
      />
      <div className="group/split flex flex-col gap-4">
        <RadioGroup
          label="Split"
          name="splitMode"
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
            options={options}
            defaultValues={defaults.participantIds}
            hint="Split equally between everyone checked."
            error={error("participantIds")}
          />
        </div>
        <SplitRows
          list="exactAmounts"
          legend="Exact amounts"
          hint={`Each person's amount in ${currency}. Leave blank for anyone not sharing. The amounts must add up to the total.`}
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
  list: SplitRowList;
  legend: string;
  hint: string;
  inputMode: "numeric" | "decimal";
  className: string;
};

/**
 * One input per member for exact amounts or shares, labelled with the
 * member's name; the legend tells the two sections' inputs apart. Each row's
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
        const rowField = splitRowField(defaults, list, member.id);
        return (
          // break-words is inherited: a long name wraps in Input's label.
          <div key={member.id} className="min-w-0 break-words">
            <Input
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
