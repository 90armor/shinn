import { z } from "zod";
import type { CurrencyCode } from "@/lib/currency";
import {
  DESCRIPTION_MAX_LENGTH,
  EXPENSE_DATE_MAX_YEARS_BACK,
  PARTICIPANTS_MAX,
  SHARES_MAX,
  SPLIT_NOTE_MAX_LENGTH,
  SPLIT_ROWS_MAX,
} from "@/lib/limits";
import {
  formatMoney,
  parseAmount,
  toLatinDigits,
  type Money,
} from "@/lib/money";
import type { ExactPart, ExpenseSplit } from "@/lib/split";
import {
  addDays,
  formatCalendarDate,
  isTimeZone,
  subtractYears,
  todayInTimeZone,
} from "@/lib/time";
import { idSchema, positiveAmountSchema } from "@/lib/validation";

/** Step 1: only the group id, so the service can load the group's currency. */
export const addExpenseGroupSchema = z.object({ groupId: idSchema });

const PARTICIPANTS_REQUIRED = "Choose at least one person";

/**
 * Untrusted id list. Cheap checks first: the size bound runs before any
 * per-id work and before the service queries the DB with these ids.
 * Per-id errors stay on `participantIds` (refine, not an element schema),
 * so the form shows them on the field.
 */
const participantIdsSchema = z
  .array(z.string(PARTICIPANTS_REQUIRED), PARTICIPANTS_REQUIRED)
  .min(1, PARTICIPANTS_REQUIRED)
  .max(PARTICIPANTS_MAX, `At most ${PARTICIPANTS_MAX} people per expense`)
  .refine((ids) => ids.every((id) => idSchema.safeParse(id).success), {
    message: "Invalid ID",
    abort: true,
  })
  .refine((ids) => new Set(ids).size === ids.length, {
    message: "Each person can only be chosen once",
  });

/** Optional; trimmed; blank (or missing) -> null. */
const descriptionSchema = z
  .string("Description must be text")
  .trim()
  .max(
    DESCRIPTION_MAX_LENGTH,
    `Description must be at most ${DESCRIPTION_MAX_LENGTH} characters`,
  )
  .optional()
  .transform((text) => (text ? text : null));

/**
 * The day the expense happened: a calendar date "YYYY-MM-DD", stored as that
 * string (no time, no time zone). z.iso.date checks the format and that the
 * day exists (no 2026-02-30). The range is checked on the whole object (it
 * needs the time zone): see withDateRange.
 */
const dateSchema = z.iso.date("Choose a date");

// Only for input no form sends (forms always post a string, maybe blank).
const TIME_ZONE_MESSAGE = "Invalid time zone";

/**
 * The browser's IANA time zone ("Asia/Phnom_Penh"), sent by the form as a
 * hidden field so "today" is the user's day, not the server's UTC one. Any
 * string up to 64 characters: a zone the server does not know (blank, a name
 * newer than its tzdata, Chrome's "Etc/Unknown") falls back to the widest
 * range (dateBounds) instead of blocking the save. Untrusted: a forged zone
 * moves the range by at most about a day, fine for a typo guard. The bound
 * runs before Intl sees the string.
 */
const timeZoneSchema = z.string(TIME_ZONE_MESSAGE).max(64, TIME_ZONE_MESSAGE);

/**
 * The server's clock (`now`, read once by the service) and, for an edit, the
 * expense's saved date, which may be kept even when it is out of range.
 */
export type ExpenseDateRange = Readonly<{ now: Date; savedDate?: string }>;

/**
 * The allowed dates, both ends included. A known zone: from the same day
 * EXPENSE_DATE_MAX_YEARS_BACK years ago to today there. An unknown one: every
 * zone's today is within a day of the UTC day (UTC-12 to UTC+14), so from a
 * day before the earliest to a day after the UTC day.
 */
function dateBounds(
  now: Date,
  timeZone: string,
): { earliest: string; latest: string } {
  if (isTimeZone(timeZone)) {
    const today = todayInTimeZone(now, timeZone);
    return {
      earliest: subtractYears(today, EXPENSE_DATE_MAX_YEARS_BACK),
      latest: today,
    };
  }
  const utcToday = todayInTimeZone(now, "UTC");
  return {
    earliest: subtractYears(addDays(utcToday, -1), EXPENSE_DATE_MAX_YEARS_BACK),
    latest: addDays(utcToday, 1),
  };
}

/**
 * The date must be within dateBounds for the sent time zone; an unchanged
 * saved date is kept. Runs
 * even when other fields failed (`when`), so its error shows with theirs, but
 * only once the date and time zone themselves are valid.
 */
function withDateRange<S extends z.ZodType<{ date: string; timeZone: string }>>(
  schema: S,
  range: ExpenseDateRange,
): S {
  return schema.superRefine(
    (value, ctx) => {
      if (range.savedDate !== undefined && value.date === range.savedDate) {
        return;
      }
      const { earliest, latest } = dateBounds(range.now, value.timeZone);
      if (value.date < earliest || value.date > latest) {
        ctx.addIssue({
          code: "custom",
          path: ["date"],
          message: `Choose a date from ${formatCalendarDate(earliest)} to today`,
        });
      }
    },
    {
      when: (payload) =>
        !payload.issues.some(
          (issue) =>
            issue.path === undefined ||
            issue.path.length === 0 ||
            issue.path[0] === "date" ||
            issue.path[0] === "timeZone",
        ),
    },
  );
}

/** The fields of an expense, shared by add and edit. */
function expenseShape(currency: CurrencyCode) {
  return {
    groupId: idSchema,
    // Same rule as idSchema (lowercased), with a field message of its own.
    payerId: z.uuidv4("Choose who paid").toLowerCase(),
    amount: positiveAmountSchema(currency),
    description: descriptionSchema,
    date: dateSchema,
    timeZone: timeZoneSchema,
    splitMode: splitModeSchema,
    // Read by withSplit, according to the mode (each mode reads only its own).
    participantIds: z.unknown().optional(),
    splitMemberIds: z.unknown().optional(),
    exactAmounts: z.unknown().optional(),
    exactNotes: z.unknown().optional(),
    shareCounts: z.unknown().optional(),
  };
}

// ---- The split ----

/** How an expense is shared; the values Expense.splitMode can hold. */
export const SPLIT_MODES = [
  "equal",
  "exact",
  "shares",
] as const satisfies readonly ExpenseSplit["mode"][];
export type SplitMode = (typeof SPLIT_MODES)[number];

/**
 * Missing means equal, for a direct service caller (tests). The form always
 * sends one; its action reads a missing field as "", which is an error.
 */
const splitModeSchema = z
  .enum(SPLIT_MODES, "Choose how to split")
  .default("equal");

/**
 * The fields withSplit reads; the lists stay unknown until the mode picks
 * them.
 */
const SPLIT_FIELDS = [
  "splitMode",
  "participantIds",
  "splitMemberIds",
  "exactAmounts",
  "exactNotes",
  "shareCounts",
] as const;

type SplitFields = {
  splitMode: SplitMode;
  participantIds?: unknown;
  splitMemberIds?: unknown;
  exactAmounts?: unknown;
  exactNotes?: unknown;
  shareCounts?: unknown;
};

type SplitIssue = { path: PropertyKey[]; message: string };
type ReadSplit =
  | { ok: true; split: ExpenseSplit; participantIds: string[] }
  | { ok: false; issues: SplitIssue[] };

const SPLIT_FORGED = "Invalid split";
const SPLIT_TOO_MANY_ROWS = "Too many members in this form";
const SHARE_FORMAT = `Enter a whole number from 1 to ${SHARES_MAX}`;
const SHARE_RANGE = `A share must be from 1 to ${SHARES_MAX}`;
const NOTE_TOO_LONG = `A note must be at most ${SPLIT_NOTE_MAX_LENGTH} characters`;
const NOTE_WITHOUT_AMOUNT = "Enter an amount, or clear the note";

function issue(path: PropertyKey[], message: string): ReadSplit {
  return { ok: false, issues: [{ path, message }] };
}

/** An exact amount row: a parseAmount Result in minor units (>= 0). */
function readExactRow(
  text: string,
  currency: CurrencyCode,
): { ok: true; value: bigint } | { ok: false; message: string } {
  const parsed = parseAmount(text, currency);
  return parsed.ok
    ? { ok: true, value: parsed.value.amount }
    : { ok: false, message: parsed.error.message };
}

/**
 * A share row: 1-3 digits, 0-9 or Burmese (so "007" is 7; no sign, exponent or
 * decimals), at most SHARES_MAX. A small count, unlike an exact amount, which
 * follows the Amount field's rules (no leading zeros).
 */
function readShareRow(
  text: string,
): { ok: true; value: bigint } | { ok: false; message: string } {
  const digits = toLatinDigits(text);
  if (!/^\d{1,3}$/.test(digits)) return { ok: false, message: SHARE_FORMAT };
  const value = BigInt(digits);
  return value > BigInt(SHARES_MAX)
    ? { ok: false, message: SHARE_RANGE }
    : { ok: true, value };
}

/**
 * Exact amounts or shares: one hidden member id per member (splitMemberIds)
 * and one value per member in the same order; exact also reads one optional
 * note per member (exactNotes, same order). Checks, in order:
 * 1. size bounds (SPLIT_ROWS_MAX) before any per-row work;
 * 2. the lists' shape: lists of strings, same length, valid unique ids
 *    (our form always sends them so: anything else is forged, shown at the
 *    top). Missing notes (a direct service caller) read as all blank;
 * 3. each row, trimmed: blank or 0 is "not sharing"; errors keyed
 *    `<list>.<index>`, under that row's input. A note is at most
 *    SPLIT_NOTE_MAX_LENGTH, and a note on a row that is not sharing is an
 *    error on its amount (so the note is never dropped unseen);
 * 4. the people sharing (filled rows only): at least 1, at most
 *    PARTICIPANTS_MAX, on the section.
 * The exact amounts' sum is checked separately (it needs a valid amount).
 */
function readUnequalSplit(
  mode: "exact" | "shares",
  fields: SplitFields,
  currency: CurrencyCode,
): ReadSplit {
  const listKey = mode === "exact" ? "exactAmounts" : "shareCounts";
  const ids = fields.splitMemberIds;
  const rows = fields[listKey];
  const notes = mode === "exact" ? fields.exactNotes : undefined;

  const bounds: SplitIssue[] = [];
  if (Array.isArray(ids) && ids.length > SPLIT_ROWS_MAX) {
    bounds.push({ path: ["splitMemberIds"], message: SPLIT_TOO_MANY_ROWS });
  }
  if (Array.isArray(rows) && rows.length > SPLIT_ROWS_MAX) {
    bounds.push({ path: [listKey], message: SPLIT_TOO_MANY_ROWS });
  }
  if (Array.isArray(notes) && notes.length > SPLIT_ROWS_MAX) {
    bounds.push({ path: ["exactNotes"], message: SPLIT_TOO_MANY_ROWS });
  }
  if (bounds.length > 0) return { ok: false, issues: bounds };

  if (
    !Array.isArray(ids) ||
    !Array.isArray(rows) ||
    ids.length !== rows.length ||
    !ids.every((id) => typeof id === "string") ||
    !rows.every((row) => typeof row === "string")
  ) {
    return issue(["splitMemberIds"], SPLIT_FORGED);
  }
  if (
    notes !== undefined &&
    (!Array.isArray(notes) ||
      notes.length !== ids.length ||
      !notes.every((note) => typeof note === "string"))
  ) {
    return issue(["splitMemberIds"], SPLIT_FORGED);
  }
  // Checked just above: undefined or strings, one per member.
  const noteRows = notes as readonly string[] | undefined;
  const memberIds: string[] = [];
  for (const id of ids) {
    const parsed = idSchema.safeParse(id);
    if (!parsed.success) return issue(["splitMemberIds"], "Invalid ID");
    memberIds.push(parsed.data);
  }
  if (new Set(memberIds).size !== memberIds.length) {
    return issue(["splitMemberIds"], SPLIT_FORGED);
  }

  const rowIssues: SplitIssue[] = [];
  const parts: ExactPart[] = [];
  rows.forEach((row: string, i) => {
    const text = row.trim();
    const note = noteRows?.[i].trim() ?? "";
    if (note.length > SPLIT_NOTE_MAX_LENGTH) {
      rowIssues.push({ path: ["exactNotes", i], message: NOTE_TOO_LONG });
    }
    if (text === "") {
      if (note !== "") {
        rowIssues.push({ path: [listKey, i], message: NOTE_WITHOUT_AMOUNT });
      }
      return;
    }
    const read =
      mode === "exact" ? readExactRow(text, currency) : readShareRow(text);
    if (!read.ok) {
      rowIssues.push({ path: [listKey, i], message: read.message });
    } else if (read.value === 0n) {
      if (note !== "") {
        rowIssues.push({ path: [listKey, i], message: NOTE_WITHOUT_AMOUNT });
      }
    } else if (mode === "exact") {
      parts.push({
        participantId: memberIds[i],
        value: read.value,
        note: note === "" ? null : note,
      });
    } else {
      parts.push({ participantId: memberIds[i], value: read.value });
    }
  });
  if (rowIssues.length > 0) return { ok: false, issues: rowIssues };

  if (parts.length === 0) {
    return issue(
      [listKey],
      mode === "exact"
        ? "Enter an amount for at least one person"
        : "Enter a share for at least one person",
    );
  }
  if (parts.length > PARTICIPANTS_MAX) {
    return issue([listKey], `At most ${PARTICIPANTS_MAX} people per expense`);
  }
  return {
    ok: true,
    split: { mode, parts },
    participantIds: parts.map((part) => part.participantId),
  };
}

/**
 * The split the mode asks for; equal reads only participantIds, with its own
 * messages.
 */
function readSplit(fields: SplitFields, currency: CurrencyCode): ReadSplit {
  if (fields.splitMode !== "equal") {
    return readUnequalSplit(fields.splitMode, fields, currency);
  }
  const parsed = participantIdsSchema.safeParse(fields.participantIds);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((problem) => ({
        path: ["participantIds", ...problem.path],
        message: problem.message,
      })),
    };
  }
  return {
    ok: true,
    split: { mode: "equal", participantIds: parsed.data },
    participantIds: parsed.data,
  };
}

/**
 * The expense without the raw split fields (the output has `split`
 * instead).
 */
function withoutSplitFields<T extends SplitFields>(
  value: T,
): Omit<T, (typeof SPLIT_FIELDS)[number]> {
  const rest: Partial<T> = { ...value };
  for (const key of SPLIT_FIELDS) delete rest[key];
  return rest as Omit<T, (typeof SPLIT_FIELDS)[number]>;
}

/** True when an issue is at the root (not an object) or on one of `keys`. */
function hasIssueOn(
  issues: readonly z.core.$ZodRawIssue[],
  keys: readonly PropertyKey[],
): boolean {
  return issues.some(
    (problem) =>
      problem.path === undefined ||
      problem.path.length === 0 ||
      keys.includes(problem.path[0]),
  );
}

/**
 * Reads the split, then returns the expense with `split` and `participantIds`
 * (the people sharing, in every mode) instead of the raw split fields.
 * - The split checks run even when other fields failed (`when`), so their
 *   errors show with the others; only a bad mode (or a non-object) skips them.
 * - The exact amounts must add up to the amount: checked only when the amount
 *   and the split are valid, so it never reports a sum of rows with errors.
 * The transform runs only when everything is valid.
 */
function withSplit<S extends z.ZodType<SplitFields & { amount: Money }>>(
  schema: S,
  currency: CurrencyCode,
) {
  return schema
    .superRefine(
      (value, ctx) => {
        const read = readSplit(value, currency);
        if (read.ok) return;
        for (const problem of read.issues) {
          ctx.addIssue({
            code: "custom",
            path: problem.path,
            message: problem.message,
          });
        }
      },
      { when: (payload) => !hasIssueOn(payload.issues, ["splitMode"]) },
    )
    .superRefine(
      (value, ctx) => {
        const read = readSplit(value, currency);
        if (!read.ok || read.split.mode !== "exact") return;
        const sum = read.split.parts.reduce((a, part) => a + part.value, 0n);
        if (sum !== value.amount.amount) {
          ctx.addIssue({
            code: "custom",
            path: ["exactAmounts"],
            message: `The amounts add up to ${formatMoney({ amount: sum, currency })}, not ${formatMoney(value.amount)}`,
          });
        }
      },
      {
        when: (payload) =>
          !hasIssueOn(payload.issues, ["amount", ...SPLIT_FIELDS]),
      },
    )
    .transform((value, ctx) => {
      const read = readSplit(value, currency);
      if (!read.ok) {
        // Unreachable: the first check reported these already.
        ctx.addIssue({ code: "custom", message: SPLIT_FORGED });
        return z.NEVER;
      }
      return {
        ...withoutSplitFields(value),
        participantIds: read.participantIds,
        split: read.split,
      };
    });
}

/**
 * Step 2, built with the group's currency and the date range. Membership of
 * payer/participants in this group is checked by the service against the
 * DB, not here. The payer may or may not be a participant.
 */
export function addExpenseSchema(
  currency: CurrencyCode,
  range: ExpenseDateRange,
) {
  return withSplit(
    withDateRange(z.object(expenseShape(currency)), range),
    currency,
  );
}

/** What callers may send (untrusted, before parsing). */
export type AddExpenseInput = z.input<ReturnType<typeof addExpenseSchema>>;

/**
 * Edit: the add rules plus the id of the expense to change (scoped by the
 * service). `range.savedDate` is the expense's date as stored.
 */
export function updateExpenseSchema(
  currency: CurrencyCode,
  range: ExpenseDateRange,
) {
  return withSplit(
    withDateRange(
      z.object({ ...expenseShape(currency), expenseId: idSchema }),
      range,
    ),
    currency,
  );
}

/** Delete: only the two ids; the service scopes the expense by groupId. */
export const deleteExpenseSchema = z.object({
  groupId: idSchema,
  expenseId: idSchema,
});

/** Restore: the deleted expense's id (its copy keeps it) and the group. */
export const restoreExpenseSchema = deleteExpenseSchema;

const minorUnitsTextSchema = z.string().regex(/^\d+$/);

/**
 * DeletedExpense.data: the expense as it was, so a restore can write it back
 * under the same id. Names are kept to say who is missing when a member was
 * removed since. Amounts and values are minor units as text (JSON has no
 * bigint); createdAt is an ISO time.
 */
export const deletedExpenseDataSchema = z.object({
  description: z.string().nullable(),
  amount: minorUnitsTextSchema,
  date: z.string(),
  splitMode: z.enum(SPLIT_MODES),
  createdAt: z.iso.datetime(),
  payer: z.object({ id: idSchema, name: z.string() }),
  participants: z
    .array(
      z.object({
        id: idSchema,
        name: z.string(),
        value: minorUnitsTextSchema.nullable(),
        note: z.string().nullable(),
      }),
    )
    .min(1),
});

export type DeletedExpenseData = z.infer<typeof deletedExpenseDataSchema>;
