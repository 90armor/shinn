import { formatAmount, formatMoney, parseAmount } from "@/lib/money";
import type { ExpenseSplit } from "@/lib/split";
import { formatCalendarDate } from "@/lib/time";
import { splitShort } from "./expenseSummary";
import { splitVersion } from "./expenseVersion";
import {
  initialEditExpenseFormState,
  type EditExpenseFormValues,
} from "./formState";
import type { Expense } from "./service";
import { readExactRow, readShareRow } from "./splitRows";

/** An edit that was refused because the expense had changed since it was opened. */
export type EditConflict = Readonly<{
  /** The expense the edit started from. */
  base: Expense;
  /** The expense as saved now. */
  current: Expense;
  /** What the form sent. */
  typed: EditExpenseFormValues;
}>;

/** One part someone else changed. */
export type ConflictLine = Readonly<{
  label: string;
  /** "30,000 → 45,000 MMK". */
  change: string;
  /** Said when the user changed the same part to something else. */
  kept: string | null;
}>;

/**
 * The split the form sent, or null when a row can't be read. Only the sent
 * mode's rows count (the hidden ones are posted too); blank and 0 rows are
 * people not sharing, as in the schema.
 */
function typedSplit(
  typed: EditExpenseFormValues,
  currency: Expense["amount"]["currency"],
): ExpenseSplit | null {
  if (typed.splitMode === "equal") {
    return { mode: "equal", participantIds: typed.participantIds };
  }
  const mode = typed.splitMode;
  if (mode !== "exact" && mode !== "shares") return null;
  const rows = mode === "exact" ? typed.exactAmounts : typed.shareCounts;
  const parts: { participantId: string; value: bigint; note: string | null }[] =
    [];
  for (const [i, participantId] of typed.splitMemberIds.entries()) {
    const text = (rows[i] ?? "").trim();
    const note = (mode === "exact" && typed.exactNotes[i]?.trim()) || null;
    const row =
      text === ""
        ? { ok: true as const, value: 0n }
        : mode === "exact"
          ? readExactRow(text, currency)
          : readShareRow(text);
    if (!row.ok) return null;
    if (row.value > 0n) parts.push({ participantId, value: row.value, note });
    else if (note !== null) return null; // a note with no amount: an error
  }
  return { mode, parts };
}

type Part = "amount" | "date" | "description" | "payer" | "split";

/**
 * Which parts the sent form changes in `expense`, compared by meaning ("1000"
 * is "1,000.00"). Text that can't be read counts as a change.
 */
function changedParts(
  typed: EditExpenseFormValues,
  expense: Expense,
): Record<Part, boolean> {
  const { currency } = expense.amount;
  const amount = parseAmount(typed.amount, currency);
  const split = typedSplit(typed, currency);
  return {
    amount: !amount.ok || amount.value.amount !== expense.amount.amount,
    date: typed.date !== expense.date,
    description: (typed.description.trim() || null) !== expense.description,
    payer: typed.payerId !== expense.payer.id,
    split:
      split === null || splitVersion(split) !== splitVersion(expense.split),
  };
}

/**
 * The form to show after the conflict: what the user changed stays, every
 * other part takes its value as saved now. The split is one part (mode,
 * people, amounts, notes, shares), taken whole from one side.
 */
export function mergeEdit(conflict: EditConflict): EditExpenseFormValues {
  const { base, current, typed } = conflict;
  const mine = changedParts(typed, base);
  const now = initialEditExpenseFormState(typed.groupId, current).values;
  const split = mine.split ? typed : now;
  return {
    ...now,
    timeZone: typed.timeZone,
    amount: mine.amount ? typed.amount : now.amount,
    date: mine.date ? typed.date : now.date,
    description: mine.description ? typed.description : now.description,
    payerId: mine.payer ? typed.payerId : now.payerId,
    splitMode: split.splitMode,
    participantIds: split.participantIds,
    splitMemberIds: split.splitMemberIds,
    exactAmounts: split.exactAmounts,
    exactNotes: split.exactNotes,
    shareCounts: split.shareCounts,
  };
}

/** The parts someone else changed, in the form's order. */
export function conflictLines(conflict: EditConflict): ConflictLine[] {
  const { base, current, typed } = conflict;
  const theirs = changedParts(
    initialEditExpenseFormState(typed.groupId, base).values,
    current,
  );
  const mine = changedParts(typed, base);
  const differs = changedParts(typed, current);
  const lines: ConflictLine[] = [];
  const add = (part: Part, label: string, change: string, text = "") => {
    if (!theirs[part]) return;
    const kept = mine[part] && differs[part];
    lines.push({
      label,
      change,
      kept: kept
        ? `${text.trim() && `You typed ${text.trim()}. `}Yours is kept below.`
        : null,
    });
  };
  const ways = (expense: Expense) => splitShort(expense).replace(/^split /, "");
  const description = (expense: Expense) => expense.description ?? "(none)";

  add(
    "amount",
    "Amount",
    `${formatAmount(base.amount)} → ${formatMoney(current.amount)}`,
    typed.amount,
  );
  add(
    "date",
    "Date",
    `${formatCalendarDate(base.date)} → ${formatCalendarDate(current.date)}`,
  );
  add(
    "description",
    "Description",
    `${description(base)} → ${description(current)}`,
    typed.description,
  );
  add("payer", "Paid by", `${base.payer.name} → ${current.payer.name}`);
  add(
    "split",
    "Split",
    ways(base) === ways(current)
      ? "Changed. Check it below."
      : `${ways(base)} → ${ways(current)}`,
  );
  return lines;
}
