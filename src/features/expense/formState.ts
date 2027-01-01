import type { AppError } from "@/lib/appError";
import {
  formError,
  readFormFields,
  readFormList,
  toFormState,
  type FormState,
} from "@/lib/formState";
import { formatAmount } from "@/lib/money";
import { versionOf } from "./expenseVersion";
import type { Expense } from "./service";

// Hidden groupId, expenseId (Add: the new expense's, kept for a retry,
// withExpenseId; Edit: the one to change) and timeZone (the browser's, for the
// date range) + visible payer, amount, description, date and the split: its
// mode, the equal checkboxes (participantIds), and per member a hidden id
// (splitMemberIds) with an exact amount, an exact note and a share count, in
// the same order.
export const ADD_EXPENSE_TEXT_FIELDS = [
  "groupId",
  "expenseId",
  "payerId",
  "amount",
  "description",
  "date",
  "timeZone",
  "splitMode",
] as const;
type AddExpenseTextField = (typeof ADD_EXPENSE_TEXT_FIELDS)[number];
const ADD_EXPENSE_LIST_FIELDS = [
  "participantIds",
  "splitMemberIds",
  "exactAmounts",
  "exactNotes",
  "shareCounts",
] as const;
type AddExpenseListField = (typeof ADD_EXPENSE_LIST_FIELDS)[number];
/** The per-member lists of the exact (amount, note) and shares sections. */
export type SplitRowList = "exactAmounts" | "exactNotes" | "shareCounts";
/** One row's error key, e.g. "exactAmounts.2": the row's index as sent. */
export type SplitRowField = `${SplitRowList}.${number}`;
export type AddExpenseField =
  AddExpenseTextField | AddExpenseListField | SplitRowField;
// Plus one row key per row that was sent: see visibleFields.
const ADD_EXPENSE_VISIBLE_FIELDS = [
  "payerId",
  "amount",
  "description",
  "date",
  "participantIds",
  "splitMode",
  "exactAmounts",
  "exactNotes",
  "shareCounts",
] as const;

export type AddExpenseFormValues = Record<AddExpenseTextField, string> &
  Record<AddExpenseListField, string[]>;

/**
 * The fields the form shows an error on: the static ones, plus a row key for
 * every row that was sent (`exactAmounts.<i>` / `shareCounts.<i>`, i below the
 * number of hidden member ids). Built per call because the rows are the
 * group's members. A row key past them has no input, so it shows at the top.
 */
function visibleFields(
  values: Pick<AddExpenseFormValues, "splitMemberIds">,
): AddExpenseField[] {
  const rows: AddExpenseField[] = [];
  for (let i = 0; i < values.splitMemberIds.length; i++) {
    rows.push(`exactAmounts.${i}`, `exactNotes.${i}`, `shareCounts.${i}`);
  }
  return [...ADD_EXPENSE_VISIBLE_FIELDS, ...rows];
}

/**
 * What a member's row holds, matched by member id (not by position, so a
 * member list that changed since the values were sent or saved can't put a
 * value under the wrong name); "" when the member has none.
 */
export function splitRowValue<List extends SplitRowList>(
  values: Readonly<Record<"splitMemberIds" | List, readonly string[]>>,
  list: List,
  memberId: string,
): string {
  const index = values.splitMemberIds.indexOf(memberId);
  return index === -1 ? "" : (values[list][index] ?? "");
}

/**
 * A member's row error key: its index in the hidden ids that were sent, or
 * undefined.
 */
export function splitRowField(
  values: Readonly<{ splitMemberIds: readonly string[] }>,
  list: SplitRowList,
  memberId: string,
): SplitRowField | undefined {
  const index = values.splitMemberIds.indexOf(memberId);
  return index === -1 ? undefined : `${list}.${index}`;
}

/**
 * What a member's Shares box starts with: 1 for each person sharing, so a
 * switch to Shares starts from an equal split. A Shares split, and shares
 * already filled in, come back as they were, blanks too.
 */
export function shareRowValue(
  values: Readonly<
    Record<
      "participantIds" | "splitMemberIds" | "shareCounts",
      readonly string[]
    > & { splitMode: string }
  >,
  memberId: string,
): string {
  if (
    values.splitMode !== "shares" &&
    values.shareCounts.every((count) => count === "")
  ) {
    return values.participantIds.includes(memberId) ? "1" : "";
  }
  return splitRowValue(values, "shareCounts", memberId);
}

/** The values an error can be about, as sent or as now typed (isCorrected). */
type SentExpenseValues = Readonly<
  Record<"amount" | "description" | "payerId" | "splitMode", string> &
    Record<AddExpenseListField, readonly string[]>
>;

export type AddExpenseFormState = FormState<
  AddExpenseField,
  AddExpenseFormValues
>;

/**
 * Also the state after a successful add, so every field clears. The date and
 * time zone are blank: both are the browser's, so AddExpenseForm fills them in.
 */
export function initialAddExpenseFormState(
  groupId: string,
): AddExpenseFormState {
  return {
    error: null,
    values: {
      groupId,
      expenseId: "",
      payerId: "",
      amount: "",
      description: "",
      date: "",
      timeZone: "",
      participantIds: [],
      splitMode: "equal",
      splitMemberIds: [],
      exactAmounts: [],
      exactNotes: [],
      shareCounts: [],
    },
  };
}

function readListFields(
  formData: FormData,
): Record<AddExpenseListField, string[]> {
  const lists = {} as Record<AddExpenseListField, string[]>;
  for (const field of ADD_EXPENSE_LIST_FIELDS) {
    lists[field] = readFormList(formData, field);
  }
  return lists;
}

export function readAddExpenseForm(formData: FormData): AddExpenseFormValues {
  return {
    ...readFormFields(formData, ADD_EXPENSE_TEXT_FIELDS),
    ...readListFields(formData),
  };
}

export function toAddExpenseFormState(
  error: AppError,
  values: AddExpenseFormValues,
): AddExpenseFormState {
  return toFormState(error, values);
}

/**
 * Whether what `field`'s error was about has changed since it was sent, so the
 * error is out of date: its own value, and for the exact amounts' sum the
 * Amount too. Typed back to what was sent, the error is right again. Rows are
 * matched by member, as splitRowValue. Not for the date (docs/decisions/
 * forms-and-pages.md › An error goes once its field is changed).
 */
export function isCorrected(
  field: AddExpenseField,
  sent: SentExpenseValues,
  typed: SentExpenseValues,
): boolean {
  const rowsDiffer = (list: SplitRowList) =>
    typed.splitMemberIds.some(
      (id) => splitRowValue(typed, list, id) !== splitRowValue(sent, list, id),
    );
  switch (field) {
    case "amount":
    case "description":
    case "payerId":
    case "splitMode":
      return typed[field] !== sent[field];
    case "participantIds":
      return (
        typed.participantIds.length !== sent.participantIds.length ||
        typed.participantIds.some((id) => !sent.participantIds.includes(id))
      );
    case "exactAmounts":
      // The Amount only matters to the sum, not to "for at least one person".
      return (
        rowsDiffer("exactAmounts") ||
        (typed.amount !== sent.amount &&
          sent.exactAmounts.some((row) => row.trim() !== ""))
      );
    case "shareCounts":
      return rowsDiffer("shareCounts");
  }
  const [list, index] = field.split(".");
  const memberId = sent.splitMemberIds[Number(index)];
  if (index === undefined || memberId === undefined) return false;
  const rowDiffers = (one: SplitRowList) =>
    splitRowValue(typed, one, memberId) !== splitRowValue(sent, one, memberId);
  return (
    rowDiffers(list as SplitRowList) ||
    // "Enter an amount, or clear the note" shows on an amount of blank or 0.
    (list === "exactAmounts" &&
      Number(splitRowValue(sent, "exactAmounts", memberId)) === 0 &&
      rowDiffers("exactNotes"))
  );
}

export function addExpenseFormError(
  state: AddExpenseFormState,
): string | undefined {
  return formError(state, visibleFields(state.values));
}

/**
 * Wraps the add action in the browser: a new expense gets its id as it is first
 * sent. The state that comes back holds it, so the form sends the same one when
 * it is tried again, and the server can tell a retry from a second expense.
 * `newId`: undefined where the browser can't make one; the server then does.
 */
export function withExpenseId(
  action: (
    prevState: AddExpenseFormState,
    formData: FormData,
  ) => Promise<AddExpenseFormState>,
  newId: () => string | undefined = () => crypto.randomUUID?.(),
): typeof action {
  return (prevState, formData) => {
    if (!formData.get("expenseId")) formData.set("expenseId", newId() ?? "");
    return action(prevState, formData);
  };
}

// ---- Edit: the add fields plus the hidden basedOn (expenseVersion) ----

export const EDIT_EXPENSE_TEXT_FIELDS = [
  ...ADD_EXPENSE_TEXT_FIELDS,
  "basedOn",
] as const;
export type EditExpenseField = AddExpenseField | "basedOn";
export type EditExpenseFormValues = AddExpenseFormValues & {
  /** The version of the expense this edit started from. */
  basedOn: string;
};
export type EditExpenseFormState = FormState<
  EditExpenseField,
  EditExpenseFormValues
>;

/**
 * Starts from the saved expense; amounts have commas, as while typing
 * (amountTyping.ts). An exact or shares split lists its people as the hidden
 * member ids, with their values in the mode's list (the other lists blank);
 * exact also fills each person's note. Every mode keeps the people sharing as
 * participantIds, so switching to Equally starts from them.
 */
export function initialEditExpenseFormState(
  groupId: string,
  expense: Expense,
): EditExpenseFormState {
  const { split } = expense;
  const parts = split.mode === "equal" ? [] : split.parts;
  const valuesFor = (mode: "exact" | "shares") =>
    parts.map((part) =>
      split.mode !== mode
        ? ""
        : mode === "exact"
          ? formatAmount({
              amount: part.value,
              currency: expense.amount.currency,
            })
          : part.value.toString(),
    );
  return {
    error: null,
    values: {
      groupId,
      expenseId: expense.id,
      basedOn: versionOf(expense),
      payerId: expense.payer.id,
      amount: formatAmount(expense.amount),
      description: expense.description ?? "",
      date: expense.date,
      // The browser's; ExpenseItem sends it, not this state.
      timeZone: "",
      participantIds: expense.participants.map((member) => member.id),
      splitMode: split.mode,
      splitMemberIds: parts.map((part) => part.participantId),
      exactAmounts: valuesFor("exact"),
      exactNotes:
        split.mode === "exact"
          ? split.parts.map((part) => part.note ?? "")
          : parts.map(() => ""),
      shareCounts: valuesFor("shares"),
    },
  };
}

/**
 * Add expense filled in from a past expense (Repeat…): the same fields as
 * Edit starts from, with no version, a blank expense id (a new one is made) and
 * the date set to `today` (the browser's, as a plain Add expense uses).
 */
export function repeatExpenseFormValues(
  groupId: string,
  expense: Expense,
  today: string,
): AddExpenseFormValues {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped: a repeat is a new expense
  const { basedOn, ...values } = initialEditExpenseFormState(
    groupId,
    expense,
  ).values;
  return { ...values, expenseId: "", date: today };
}

export function readEditExpenseForm(formData: FormData): EditExpenseFormValues {
  return {
    ...readFormFields(formData, EDIT_EXPENSE_TEXT_FIELDS),
    ...readListFields(formData),
  };
}

export function toEditExpenseFormState(
  error: AppError,
  values: EditExpenseFormValues,
): EditExpenseFormState {
  return toFormState(error, values);
}

/** Same visible fields as add: groupId/expenseId errors and non-field errors show at the top. */
export function editExpenseFormError(
  state: EditExpenseFormState,
): string | undefined {
  return formError(state, visibleFields(state.values));
}

// ---- Delete: two hidden ids, no visible fields ----

export const DELETE_EXPENSE_FIELDS = ["groupId", "expenseId"] as const;
export type DeleteExpenseField = (typeof DELETE_EXPENSE_FIELDS)[number];
export type DeleteExpenseFormState = FormState<DeleteExpenseField>;

export function initialDeleteExpenseFormState(
  groupId: string,
  expenseId: string,
): DeleteExpenseFormState {
  return { error: null, values: { groupId, expenseId } };
}

export function readDeleteExpenseForm(
  formData: FormData,
): Record<DeleteExpenseField, string> {
  return readFormFields(formData, DELETE_EXPENSE_FIELDS);
}

export function toDeleteExpenseFormState(
  error: AppError,
  values: Record<DeleteExpenseField, string>,
): DeleteExpenseFormState {
  return toFormState(error, values);
}

/** Every error shows at the top: the form has no visible fields. */
export function deleteExpenseFormError(
  state: DeleteExpenseFormState,
): string | undefined {
  return formError(state, []);
}
