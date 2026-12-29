import { z } from "zod";
import type { CurrencyCode } from "@/lib/currency";
import { formatMoney } from "@/lib/money";
import {
  idSchema,
  moneyAmountSchema,
  positiveAmountSchema,
} from "@/lib/validation";

/** Step 1: only the group id, so the service can load the group's currency. */
export const addSettlementGroupSchema = z.object({ groupId: idSchema });

/**
 * Step 2, built with the group's currency: "from paid to this amount".
 * Membership of both ids in this group is checked by the service against the
 * DB, not here. The same-member rule sits on `toId` so the error has a field.
 * `lastPaymentId`: the newest payment between the two that the page knew
 * about, "" when none; the service compares it with the DB.
 * `lineAmount`: only from the part payment form, what its line says is to be
 * paid; `amount` can't be more, which catches a 0 too many. No cap: a line
 * adds up several expenses.
 */
export function addSettlementSchema(currency: CurrencyCode) {
  return z
    .object({
      groupId: idSchema,
      // idSchema with a message of its own: a part payment picks who paid.
      fromId: z.uuidv4("Choose who paid").toLowerCase(),
      toId: idSchema,
      amount: positiveAmountSchema(currency),
      lastPaymentId: z.union([idSchema, z.literal("")], "Invalid ID"),
      lineAmount: z
        .union([z.literal(""), moneyAmountSchema(currency)], "Invalid amount")
        .optional(),
    })
    .refine((settlement) => settlement.fromId !== settlement.toId, {
      message: "A member can't pay themselves",
      path: ["toId"],
    })
    .superRefine(({ amount, lineAmount }, context) => {
      if (lineAmount && amount.amount > lineAmount.amount) {
        context.addIssue({
          code: "custom",
          message: `Enter ${formatMoney(lineAmount)} or less`,
          path: ["amount"],
        });
      }
    });
}

/** What callers may send (untrusted, before parsing). */
export type AddSettlementInput = z.input<
  ReturnType<typeof addSettlementSchema>
>;

/** Undo: only the two ids; the service scopes the payment by groupId. */
export const deleteSettlementSchema = z.object({
  groupId: idSchema,
  settlementId: idSchema,
});
