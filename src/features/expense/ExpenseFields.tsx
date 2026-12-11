import { CheckboxGroup } from "@/components/CheckboxGroup";
import { DatePicker } from "@/components/DatePicker";
import { Input } from "@/components/Input";
import { RadioGroup } from "@/components/RadioGroup";
import { CURRENCY_EXPONENT, type CurrencyCode } from "@/lib/currency";
import {
  amountMaxMinorUnits,
  DESCRIPTION_MAX_LENGTH,
  EXPENSE_DATE_MAX_YEARS_BACK,
} from "@/lib/limits";
import { formatAmount } from "@/lib/money";
import { subtractYears } from "@/lib/time";
import { useLocalToday } from "./browserClock";
import type { AddExpenseField } from "./formState";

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
  };
  /** The field's error, or undefined (already hidden after a dismissed Modal). */
  error: (field: AddExpenseField) => string | undefined;
};

/** The five visible fields of an expense, shared by the Add and Edit forms. */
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
      <CheckboxGroup
        label="Shared by"
        name="participantIds"
        options={options}
        defaultValues={defaults.participantIds}
        hint="Split equally between everyone checked."
        error={error("participantIds")}
      />
    </>
  );
}
