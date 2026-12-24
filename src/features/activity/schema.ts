import { z } from "zod";
import { idSchema } from "@/lib/validation";

/** Minor units as a decimal string: bigint is not JSON-serializable. */
const minorUnitsSchema = z.string().regex(/^\d+$/);

const fromTo = <T extends z.ZodType>(value: T) =>
  z.object({ from: value, to: value });

const splitSideSchema = z.object({
  mode: z.enum(["equal", "exact", "shares"]),
  /** How many people share it. */
  count: z.number().int().positive(),
});

/** The first few names, and how many more there are. */
const someNamesSchema = z.object({
  names: z.array(z.string()),
  more: z.number().int().nonnegative(),
});

/**
 * What an edit changed besides the description and the amount, only the parts
 * that did (expenseChanges in the expense feature builds it). Long lists are
 * cut there: an entry holds what is shown, plus counts.
 */
const expenseChangesSchema = z.object({
  payer: fromTo(z.string()).optional(),
  /** "YYYY-MM-DD". */
  date: fromTo(z.string()).optional(),
  split: z
    .union([
      /** The old split could not be read (updateExpense repairs those). */
      z.literal("unreadable"),
      fromTo(splitSideSchema).extend({
        added: someNamesSchema,
        removed: someNamesSchema,
        /**
         * The people in both whose value changed (minor units for exact, the
         * count for shares) or whose note did. The notes themselves are not
         * kept: the log outlives a deleted expense.
         */
        parts: z.object({
          changes: z.array(
            z.union([
              fromTo(minorUnitsSchema).extend({ name: z.string() }),
              z.object({ name: z.string(), note: z.literal("changed") }),
            ]),
          ),
          more: z.number().int().nonnegative(),
        }),
      }),
    ])
    .optional(),
});

/**
 * One activity log entry: `kind` + a snapshot `data` taken when the change
 * happened (names as they were then, the amount in the group's minor units).
 * The DB stores `kind` and `JSON.stringify(data)`; reads parse them back with
 * this schema, so a row the app no longer understands is caught, not trusted.
 */
export const activityEntrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("group.created"),
    data: z.object({ name: z.string() }),
  }),
  z.object({
    kind: z.literal("group.renamed"),
    data: z.object({ from: z.string(), to: z.string() }),
  }),
  z.object({
    kind: z.literal("group.restored"),
    data: z.object({ name: z.string() }),
  }),
  z.object({
    kind: z.literal("member.added"),
    data: z.object({ name: z.string() }),
  }),
  z.object({
    kind: z.literal("member.removed"),
    data: z.object({ name: z.string() }),
  }),
  z.object({
    kind: z.literal("member.renamed"),
    data: z.object({ from: z.string(), to: z.string() }),
  }),
  z.object({
    kind: z.literal("expense.added"),
    data: z.object({
      description: z.string().nullable(),
      amount: minorUnitsSchema,
      payer: z.string(),
      participantCount: z.number().int().positive(),
    }),
  }),
  z.object({
    kind: z.literal("expense.updated"),
    data: z.object({
      description: z.string().nullable(),
      amount: minorUnitsSchema,
      payer: z.string(),
      participantCount: z.number().int().positive(),
      /** What a reader most needs to see changed: the old label and amount. */
      before: z.object({
        description: z.string().nullable(),
        amount: minorUnitsSchema,
      }),
      /** Missing only on entries written before edits recorded it. */
      changes: expenseChangesSchema.optional(),
    }),
  }),
  z.object({
    kind: z.literal("expense.deleted"),
    data: z.object({
      description: z.string().nullable(),
      amount: minorUnitsSchema,
      payer: z.string(),
      participantCount: z.number().int().positive(),
    }),
  }),
  z.object({
    kind: z.literal("expense.restored"),
    data: z.object({
      description: z.string().nullable(),
      amount: minorUnitsSchema,
      payer: z.string(),
      participantCount: z.number().int().positive(),
    }),
  }),
  z.object({
    kind: z.literal("payment.recorded"),
    data: z.object({
      from: z.string(),
      to: z.string(),
      amount: minorUnitsSchema,
    }),
  }),
  z.object({
    kind: z.literal("payment.undone"),
    data: z.object({
      from: z.string(),
      to: z.string(),
      amount: minorUnitsSchema,
    }),
  }),
]);

export type ActivityEntry = z.infer<typeof activityEntrySchema>;
export type ActivityKind = ActivityEntry["kind"];
export type ExpenseChanges = z.infer<typeof expenseChangesSchema>;

/** "Show older": the entries before `beforeId`, one of the same group. */
export const olderActivitySchema = z.object({
  groupId: idSchema,
  beforeId: idSchema,
});
