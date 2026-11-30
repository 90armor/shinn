import { CheckboxGroup } from "@/components/CheckboxGroup";
import { Input } from "@/components/Input";
import { RadioGroup } from "@/components/RadioGroup";
import type { CurrencyCode } from "@/lib/currency";
import { AMOUNT_MAX_MINOR_UNITS, DESCRIPTION_MAX_LENGTH } from "@/lib/limits";
import { formatAmount } from "@/lib/money";
import type { AddExpenseField } from "./formState";

type Props = {
  currency: CurrencyCode;
  members: readonly { id: string; name: string }[];
  /** Defaults for the uncontrolled fields (React resets them after an action). */
  defaults: {
    amount: string;
    description: string;
    payerId: string;
    participantIds: readonly string[];
  };
  /** The field's error, or undefined (already hidden after a dismissed Modal). */
  error: (field: AddExpenseField) => string | undefined;
};

/** The four visible fields of an expense, shared by the Add and Edit forms. */
export function ExpenseFields({ currency, members, defaults, error }: Props) {
  const options = members.map((member) => ({
    value: member.id,
    label: member.name,
  }));
  const maxAmount = formatAmount({ amount: AMOUNT_MAX_MINOR_UNITS, currency });

  return (
    <>
      <Input
        label={`Amount (${currency})`}
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        placeholder="1,000.00"
        hint={`Up to 2 decimal places, at most ${maxAmount}`}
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
