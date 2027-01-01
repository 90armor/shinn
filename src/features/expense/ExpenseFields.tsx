import { useId, useState, type ReactNode } from "react";
import { CheckboxGroup } from "@/components/CheckboxGroup";
import { DatePicker } from "@/components/DatePicker";
import { CheckIcon } from "@/components/Icons";
import { fieldInputClassName, Input } from "@/components/Input";
import { RadioGroup } from "@/components/RadioGroup";
import { SegmentedControl } from "@/components/SegmentedControl";
import { CURRENCY_EXPONENT, type CurrencyCode } from "@/lib/currency";
import { cx } from "@/lib/cx";
import {
  amountMaxMinorUnits,
  DESCRIPTION_MAX_LENGTH,
  EXPENSE_DATE_MAX_YEARS_BACK,
  SPLIT_NOTE_MAX_LENGTH,
} from "@/lib/limits";
import { formatAmount } from "@/lib/money";
import type { ExpenseSplit } from "@/lib/split";
import { subtractYears } from "@/lib/time";
import { amountTyping } from "./amountTyping";
import { useLocalToday } from "./browserClock";
import {
  isCorrected,
  shareRowValue,
  splitRowField,
  splitRowValue,
  type AddExpenseField,
  type SplitRowList,
} from "./formState";
import type { SplitPreview } from "./splitPreview";
import { useSplitPreview } from "./useSplitPreview";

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
  /**
   * Who Paid by starts on when nobody picked. It is known only after hydration
   * and can change (Who are you?), and a radio already on the page ignores a
   * new default: a new value here draws the group again, and only it, so the
   * rest of the draft stays.
   */
  paidByPreset?: string;
  /** The form's last state: a finished submit is a new object. */
  state: unknown;
  /**
   * The field's error from the last submit, or undefined (already hidden after a
   * dismissed Modal). It shows until what it was about is changed.
   */
  error: (field: AddExpenseField) => string | undefined;
};

/** The visible fields of an expense, shared by the Add and Edit forms. */
export function ExpenseFields({
  currency,
  members,
  defaults,
  paidByPreset,
  state,
  error: submitError,
}: Props) {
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
  // "0" / "0.00": a placeholder, not a sample amount that looks typed in.
  const example = formatAmount({ amount: 0n, currency });
  const splitId = useId();
  const { typed, preview } = useSplitPreview(splitId, currency);
  // What was in the form as the submit finished. Until that changes, every
  // error shows: it may hold what was typed while the submit was pending, or be
  // an Edit form opened again meanwhile, and useShowError looks for the error.
  const [arrived, setArrived] = useState({ state, typed });
  if (state !== arrived.state) setArrived({ state, typed });
  const isTypedSince = state === arrived.state && typed !== arrived.typed;
  // While there is an error, `defaults` are the values that were sent.
  const error = (field: AddExpenseField) =>
    typed && isTypedSince && isCorrected(field, defaults, typed)
      ? undefined
      : submitError(field);
  const amountError = error("amount");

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
        defaultValue={defaults.description}
        error={error("description")}
      />
      <RadioGroup
        key={paidByPreset}
        label="Paid by"
        name="payerId"
        appearance="pills"
        options={options}
        defaultValue={defaults.payerId}
        error={error("payerId")}
      />
      <div id={splitId} className="group/split flex flex-col gap-4">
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
            aside={
              <PreviewLine>
                {preview?.mode === "equal" && preview.text}
              </PreviewLine>
            }
            error={error("participantIds")}
          />
        </div>
        <SplitRows
          list="exactAmounts"
          legend="Exact amounts"
          hint={`Each person's amount in ${currency}, and what they had if you like. Leave blank for anyone not sharing.`}
          inputMode={wholeUnits ? "numeric" : "decimal"}
          placeholder={example}
          className={SHOWN_WHEN.exact}
          members={members}
          defaults={defaults}
          error={error}
          preview={preview}
        />
        <SplitRows
          list="shareCounts"
          legend="Shares"
          hint="Give 2 to someone who pays double. Leave blank for anyone not sharing."
          inputMode="numeric"
          className={SHOWN_WHEN.shares}
          members={members}
          defaults={defaults}
          error={error}
          preview={preview}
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
  /** An empty exact amount: "0" / "0.00", as in the Amount field. */
  placeholder?: string;
  className: string;
  preview: SplitPreview | null;
};

/** What the split comes to, beside its section's name; read out as it changes. */
function PreviewLine({
  children,
  tone = "text-ink",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <p
      aria-live="polite"
      className={cx(
        "flex min-w-0 items-center gap-1 text-sm font-semibold tabular-nums",
        tone,
      )}
    >
      {children}
    </p>
  );
}

/**
 * One input per member for exact amounts or shares, labelled with the
 * member's name; the section's name tells the two sections' inputs apart. Exact rows
 * also have an optional "What?" note beside the amount (ExactRow). Each row's
 * value and error are found by member id in what was sent or saved. The
 * section's own error (none filled, too many people, a wrong sum) shows below.
 */
function SplitRows({
  list,
  legend,
  hint,
  inputMode,
  placeholder,
  className,
  members,
  defaults,
  error,
  preview,
}: SplitRowsProps) {
  const id = useId();
  const legendId = `${id}-legend`;
  const hintId = `${id}-hint`;
  const sectionError = error(list);
  const errorId = sectionError ? `${id}-error` : undefined;
  const exact = preview?.mode === "exact" ? preview : null;
  const amounts = preview?.mode === "shares" ? preview.byMember : null;
  return (
    <fieldset
      aria-labelledby={legendId}
      aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
      // min-w-0: a fieldset defaults to min-inline-size: min-content.
      className={cx("min-w-0 flex-col gap-3", className)}
    >
      {/* Spans, not a <legend>: one can't stay at the top while its rows
          scroll. aria-labelledby names the group. */}
      {list === "exactAmounts" ? (
        // -mx-1 px-1 covers the rows' focus rings as they pass under it.
        <div className="sticky -top-1 -mx-1 bg-glass px-1 [container-type:scroll-state]">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-b border-transparent py-2 [@container_scroll-state(stuck:top)]:border-border">
            <span id={legendId} className="text-sm font-medium text-ink">
              {legend}
            </span>
            <PreviewLine
              tone={exact?.state === "over" ? "text-danger" : undefined}
            >
              {exact?.state === "done" && (
                <span className="text-owed">
                  <CheckIcon />
                </span>
              )}
              {exact?.text}
            </PreviewLine>
          </div>
        </div>
      ) : (
        <div>
          <span id={legendId} className="text-sm font-medium text-ink">
            {legend}
          </span>
        </div>
      )}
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
              placeholder={placeholder}
              defaults={defaults}
              error={error}
            />
          );
        }
        return (
          <ShareRow
            key={member.id}
            member={member}
            amount={amounts?.get(member.id)}
            defaults={defaults}
            error={error}
          />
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

type ShareRowProps = Pick<Props, "defaults" | "error"> & {
  member: { id: string; name: string };
  /** What the share comes to; undefined while it can't be worked out. */
  amount: string | undefined;
};

/** One shares row: the name over the amount it comes to, then the share. */
function ShareRow({ member, amount, defaults, error }: ShareRowProps) {
  const id = useId();
  const inputId = `${id}-share`;
  const amountId = `${id}-amount`;
  const field = splitRowField(defaults, "shareCounts", member.id);
  const rowError = field ? error(field) : undefined;
  const errorId = rowError ? `${id}-error` : undefined;
  return (
    // break-words is inherited: a long name wraps in the label.
    <div className="min-w-0 break-words">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <label htmlFor={inputId} className="text-sm font-medium text-ink">
            {member.name}
          </label>
          {/* min-h-5: the row keeps its height while there is no amount. */}
          <span
            id={amountId}
            className="min-h-5 text-sm text-muted tabular-nums"
          >
            {amount}
          </span>
        </div>
        <input
          // For Burmese digits: a share is too small for commas.
          ref={amountTyping}
          id={inputId}
          name="shareCounts"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={shareRowValue(defaults, member.id)}
          // It starts at 1: typing 2 must give 2, not 12.
          onFocus={(event) => event.currentTarget.select()}
          aria-describedby={[amountId, errorId].filter(Boolean).join(" ")}
          aria-invalid={rowError ? true : undefined}
          className={cx(
            fieldInputClassName(Boolean(rowError)),
            "w-18 shrink-0 text-center",
          )}
        />
      </div>
      {rowError && (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-danger">
          Error: {rowError}
        </p>
      )}
    </div>
  );
}

type ExactRowProps = Pick<Props, "defaults" | "error"> & {
  member: { id: string; name: string };
  inputMode: "numeric" | "decimal";
  placeholder: string | undefined;
};

/**
 * One exact row, as in the mockup: the member's name (the amount's label),
 * then the amount and the optional note side by side: the amount first, as
 * what is typed goes there (user, 2026-12-29). The note posts in exactNotes,
 * in member order like the amounts.
 */
function ExactRow({
  member,
  inputMode,
  placeholder,
  defaults,
  error,
}: ExactRowProps) {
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
            ref={amountTyping}
            id={amountId}
            name="exactAmounts"
            inputMode={inputMode}
            autoComplete="off"
            placeholder={placeholder}
            defaultValue={splitRowValue(defaults, "exactAmounts", member.id)}
            aria-describedby={amountErrorId}
            aria-invalid={amountError ? true : undefined}
            className={cx(
              fieldInputClassName(Boolean(amountError)),
              "w-28 min-w-0 scroll-mt-24",
            )}
          />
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
              "min-w-0 flex-1 scroll-mt-24",
            )}
          />
        </div>
        {amountError && (
          <p id={amountErrorId} className="text-sm font-medium text-danger">
            Error: {amountError}
          </p>
        )}
        {noteError && (
          <p id={noteErrorId} className="text-sm font-medium text-danger">
            Error: {noteError}
          </p>
        )}
      </div>
    </div>
  );
}
