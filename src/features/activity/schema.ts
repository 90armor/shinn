import { z } from "zod";

/** Minor units as a decimal string: bigint is not JSON-serializable. */
const minorUnitsSchema = z.string().regex(/^\d+$/);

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
