import type { CurrencyCode } from "@/lib/currency";
import { formatAmount, formatMoney } from "@/lib/money";
import { formatCalendarDate } from "@/lib/time";
import type { ActivityEntry } from "./schema";
import type { ActivityPage } from "./service";

/** How many entries the group page shows at first, and "Show older" adds each time. */
export const ACTIVITY_LIST_LIMIT = 20;

/** Shown for a stored row the app can no longer read (logged by the service). */
export const UNREADABLE_ACTIVITY_TEXT = "A change was recorded";

/**
 * One line of the activity log. An edit that says what it changed is only
 * named here: describeChanges has the rest. Amounts are snapshots in the group's minor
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
      if (entry.data.changes) {
        return description === null
          ? `Edited an expense of ${money(amount)}`
          : `Edited expense ${quoted(description)}`;
      }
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

/** One changed part of an edited expense: "Paid by", "Su", "Aung". */
export type ChangeLine = Readonly<{
  label: string;
  /** Null when only the new state is said ("Su’s note": "changed"). */
  from: string | null;
  to: string;
}>;

const MODE_WORDS = {
  equal: "equally",
  exact: "by amount",
  shares: "by shares",
} as const;

/** "Su added", "Su and Bo Bo removed", "Su, Bo Bo, Chit and 2 more added"; null for nobody. */
function whoMoved(
  { names, more }: { names: readonly string[]; more: number },
  verb: string,
): string | null {
  const all = more > 0 ? [...names, `${more} more`] : [...names];
  const last = all.pop();
  if (last === undefined) return null;
  return `${all.length > 0 ? `${all.join(", ")} and ` : ""}${last} ${verb}`;
}

/**
 * What an edit changed, one line per part in the form's order (the words of
 * conflictLines in the expense feature). Empty for every other entry, and for
 * an edit written before entries held `changes`: describeActivity says all
 * that is known of those.
 */
export function describeChanges(
  entry: ActivityEntry | null,
  currency: CurrencyCode,
): ChangeLine[] {
  if (entry?.kind !== "expense.updated" || !entry.data.changes) return [];
  const { description, amount, before, changes } = entry.data;
  const { payer, date, split } = changes;
  const money = (value: string) => ({ amount: BigInt(value), currency });
  const lines: ChangeLine[] = [];

  if (before.amount !== amount) {
    lines.push({
      label: "Amount",
      from: formatAmount(money(before.amount)),
      to: formatMoney(money(amount)),
    });
  }
  if (date) {
    lines.push({
      label: "Date",
      from: formatCalendarDate(date.from),
      to: formatCalendarDate(date.to),
    });
  }
  if (before.description !== description) {
    lines.push({
      label: "Description",
      from: before.description ?? "(none)",
      to: description ?? "(none)",
    });
  }
  if (payer) lines.push({ label: "Paid by", ...payer });
  if (split === "unreadable") {
    lines.push({ label: "Split", from: null, to: "changed" });
  } else if (split) {
    const { from, to, added, removed, parts } = split;
    if (from.mode !== to.mode) {
      lines.push({
        label: "Split",
        from: MODE_WORDS[from.mode],
        to: MODE_WORDS[to.mode],
      });
    }
    const moved = [whoMoved(added, "added"), whoMoved(removed, "removed")]
      .filter((who) => who !== null)
      .join(", ");
    if (moved) {
      lines.push({
        label: "Shared by",
        from: from.count === to.count ? null : `${from.count}`,
        to: `${to.count} ${to.count === 1 ? "person" : "people"} (${moved})`,
      });
    }
    for (const change of parts.changes) {
      if ("note" in change) {
        lines.push({
          label: `${change.name}’s note`,
          from: null,
          to: "changed",
        });
      } else if (to.mode === "exact") {
        lines.push({
          label: `${change.name}’s part`,
          from: formatAmount(money(change.from)),
          to: formatMoney(money(change.to)),
        });
      } else {
        lines.push({
          label: `${change.name}’s part`,
          from: change.from,
          to: `${change.to} ${change.to === "1" ? "share" : "shares"}`,
        });
      }
    }
    if (parts.more > 0) {
      lines.push({
        label: "More",
        from: null,
        to: `${parts.more} other ${parts.more === 1 ? "change" : "changes"}`,
      });
    }
  }
  return lines;
}

/**
 * The entries to show: the page's latest, then the ones "Show older" loaded.
 * `loaded` is everything that was on screen when it was pressed plus the
 * older page, so it has no gap in it. Entries are only ever added, so while
 * the two share one, together they have none either. When they share none
 * (a page of new entries since), some between them may be missing: only the
 * latest are shown then, and Show older loads the rest again.
 */
export function mergeActivity(
  latest: ActivityPage,
  loaded: ActivityPage | null,
): ActivityPage {
  if (!loaded) return latest;
  const loadedIds = new Set(loaded.activities.map(({ id }) => id));
  const added = latest.activities.filter(({ id }) => !loadedIds.has(id));
  if (added.length === latest.activities.length) return latest;
  return {
    activities: [...added, ...loaded.activities],
    hasOlder: loaded.hasOlder,
  };
}
