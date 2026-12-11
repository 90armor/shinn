import { z } from "zod";
import type { CurrencyCode } from "@/lib/currency";
import { DESCRIPTION_MAX_LENGTH, PARTICIPANTS_MAX } from "@/lib/limits";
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
 * day exists (no 2026-02-30). Any year is accepted, future days too: the
 * server runs in UTC and cannot know the user's "today".
 */
const dateSchema = z.iso.date("Choose a date");

/**
 * Step 2, built with the group's currency. Membership of payer/participants
 * in this group is checked by the service against the DB, not here.
 * The payer may or may not be a participant.
 */
export function addExpenseSchema(currency: CurrencyCode) {
  return z.object({
    groupId: idSchema,
    // Same rule as idSchema (lowercased), with a field message of its own.
    payerId: z.uuidv4("Choose who paid").toLowerCase(),
    amount: positiveAmountSchema(currency),
    description: descriptionSchema,
    date: dateSchema,
    participantIds: participantIdsSchema,
  });
}

/** What callers may send (untrusted, before parsing). */
export type AddExpenseInput = z.input<ReturnType<typeof addExpenseSchema>>;

/** Edit: the add rules plus the id of the expense to change (scoped by the service). */
export function updateExpenseSchema(currency: CurrencyCode) {
  return addExpenseSchema(currency).extend({ expenseId: idSchema });
}

/** Delete: only the two ids; the service scopes the expense by groupId. */
export const deleteExpenseSchema = z.object({
  groupId: idSchema,
  expenseId: idSchema,
});
