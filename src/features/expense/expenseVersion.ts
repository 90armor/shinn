import { byCodeUnit, type ExpenseSplit } from "@/lib/split";
import type { Expense } from "./service";

/** What an edit can change, as saved. */
export type VersionedExpense = Readonly<{
  payerId: string;
  amount: bigint;
  description: string | null;
  date: string;
  split: ExpenseSplit;
}>;

/** The split alone as text: the same mode, people, values and notes (a missing note is null), in any order. */
export function splitVersion(split: ExpenseSplit): string {
  const people: [id: string, value: string | null, note: string | null][] =
    split.mode === "equal"
      ? split.participantIds.map((id) => [id, null, null])
      : split.mode === "exact"
        ? split.parts.map((part) => [
            part.participantId,
            part.value.toString(),
            part.note ?? null,
          ])
        : split.parts.map((part) => [
            part.participantId,
            part.value.toString(),
            null,
          ]);
  return JSON.stringify([
    split.mode,
    people.sort((a, b) => byCodeUnit(a[0], b[0])),
  ]);
}

/**
 * Text that is equal for two expenses exactly when an edit between them would
 * change nothing. The Edit form posts the one it started from, and
 * updateExpense compares it with the saved expense. Only ever compared, never
 * parsed: a forged one can do no more than an up-to-date page.
 */
export function expenseVersion(expense: VersionedExpense): string {
  return JSON.stringify([
    expense.payerId,
    expense.amount.toString(),
    expense.description,
    expense.date,
    splitVersion(expense.split),
  ]);
}

/** expenseVersion of an expense as the page has it. */
export function versionOf(expense: Expense): string {
  return expenseVersion({
    ...expense,
    payerId: expense.payer.id,
    amount: expense.amount.amount,
  });
}
