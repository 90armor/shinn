import { z } from "zod";
import type { CurrencyCode } from "@/lib/currency";
import {
  DESCRIPTION_MAX_LENGTH,
  EXPENSE_DATE_MAX_YEARS_BACK,
  PARTICIPANTS_MAX,
} from "@/lib/limits";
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
    participantIds: participantIdsSchema,
  };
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
  return withDateRange(z.object(expenseShape(currency)), range);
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
  return withDateRange(
    z.object({ ...expenseShape(currency), expenseId: idSchema }),
    range,
  );
}

/** Delete: only the two ids; the service scopes the expense by groupId. */
export const deleteExpenseSchema = z.object({
  groupId: idSchema,
  expenseId: idSchema,
});
