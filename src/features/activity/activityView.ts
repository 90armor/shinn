import type { CurrencyCode } from "@/lib/currency";
import { formatMoney } from "@/lib/money";
import type { ActivityEntry } from "./schema";

/** How many entries the group page shows (newest first). */
export const ACTIVITY_LIST_LIMIT = 20;

/** Shown for a stored row the app can no longer read (logged by the service). */
export const UNREADABLE_ACTIVITY_TEXT = "A change was recorded";

/**
 * One line of the activity log. Amounts are snapshots in the group's minor
 * units, formatted here with the group's currency, so a later change to how
 * money is shown applies to old entries too.
 */
export function describeActivity(
  entry: ActivityEntry | null,
  currency: CurrencyCode,
): string {
  if (entry === null) return UNREADABLE_ACTIVITY_TEXT;
  const money = (amount: string) =>
    formatMoney({ amount: BigInt(amount), currency });

  const quoted = (description: string | null) =>
    description === null ? "(no description)" : `“${description}”`;
  const paidBy = (payer: string, participantCount: number) =>
    ` — paid by ${payer}, shared by ${participantCount}`;

  switch (entry.kind) {
    case "group.created":
      return `Created the group “${entry.data.name}”`;
    case "group.renamed":
      return `Renamed the group “${entry.data.from}” → “${entry.data.to}”`;
    case "group.restored":
      return `Restored the group “${entry.data.name}”`;
    case "member.added":
      return `Added member ${entry.data.name}`;
    case "member.removed":
      return `Removed member ${entry.data.name}`;
    case "member.renamed":
      return `Renamed member ${entry.data.from} → ${entry.data.to}`;
    case "expense.added": {
      const { description, amount, payer, participantCount } = entry.data;
      const what =
        description === null
          ? `Added an expense of ${money(amount)}`
          : `Added expense “${description}” ${money(amount)}`;
      return `${what}${paidBy(payer, participantCount)}`;
    }
    case "expense.updated": {
      const { description, amount, payer, participantCount, before } =
        entry.data;
      const renamed = before.description !== description;
      const title = renamed
        ? `Edited expense ${quoted(before.description)} → ${quoted(description)}`
        : description === null
          ? "Edited an expense"
          : `Edited expense ${quoted(description)}`;
      const amountPart =
        before.amount !== amount
          ? `: ${money(before.amount)} → ${money(amount)}`
          : !renamed && description === null
            ? ` of ${money(amount)}`
            : ` ${money(amount)}`;
      return `${title}${amountPart}${paidBy(payer, participantCount)}`;
    }
    case "expense.deleted": {
      const { description, amount, payer, participantCount } = entry.data;
      const what =
        description === null
          ? `Deleted an expense of ${money(amount)}`
          : `Deleted expense ${quoted(description)} ${money(amount)}`;
      return `${what}${paidBy(payer, participantCount)}`;
    }
    case "expense.restored": {
      const { description, amount, payer, participantCount } = entry.data;
      const what =
        description === null
          ? `Restored an expense of ${money(amount)}`
          : `Restored expense ${quoted(description)} ${money(amount)}`;
      return `${what}${paidBy(payer, participantCount)}`;
    }
    case "payment.recorded":
      return `Recorded a payment: ${entry.data.from} paid ${entry.data.to} ${money(entry.data.amount)}`;
    case "payment.undone":
      return `Undid a payment: ${entry.data.from} paid ${entry.data.to} ${money(entry.data.amount)}`;
  }
}
