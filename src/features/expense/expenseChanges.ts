import type { ExpenseChanges } from "@/features/activity/schema";
import type { ExpenseSplit } from "@/lib/split";
import { splitVersion } from "./expenseVersion";

/** How many added or removed people an entry names; the rest are counted. */
export const CHANGED_NAMES_MAX = 3;
/** How many changed amounts, shares and notes an entry lists; the rest are counted. */
export const CHANGED_PARTS_MAX = 4;

export type ChangeableExpense = Readonly<{
  payerId: string;
  date: string;
  split: ExpenseSplit;
}>;

type SplitChange = Exclude<NonNullable<ExpenseChanges["split"]>, "unreadable">;
type PartChange = SplitChange["parts"]["changes"][number];

/** Id -> value and note; both null for an equal split. */
function partsOf(split: ExpenseSplit) {
  const parts = new Map<
    string,
    { value: bigint | null; note: string | null }
  >();
  if (split.mode === "equal") {
    for (const id of split.participantIds) {
      parts.set(id, { value: null, note: null });
    }
  } else if (split.mode === "exact") {
    for (const { participantId, value, note } of split.parts) {
      parts.set(participantId, { value, note: note ?? null });
    }
  } else {
    for (const { participantId, value } of split.parts) {
      parts.set(participantId, { value, note: null });
    }
  }
  return parts;
}

/**
 * What an edit changed, for its activity entry: payer, date and split, only
 * the parts that did (the entry holds the description and amount itself).
 * `names` has every member id in either version. A null old split is one that
 * could not be read.
 */
export function expenseChanges(
  before: Omit<ChangeableExpense, "split"> & { split: ExpenseSplit | null },
  after: ChangeableExpense,
  names: ReadonlyMap<string, string>,
): ExpenseChanges {
  const nameOf = (id: string): string => {
    const name = names.get(id);
    if (name === undefined) throw new Error(`No name for member ${id}`);
    return name;
  };
  const changes: ExpenseChanges = {};
  if (before.payerId !== after.payerId) {
    changes.payer = { from: nameOf(before.payerId), to: nameOf(after.payerId) };
  }
  if (before.date !== after.date) {
    changes.date = { from: before.date, to: after.date };
  }
  if (before.split === null) {
    changes.split = "unreadable";
  } else if (splitVersion(before.split) !== splitVersion(after.split)) {
    changes.split = splitChange(before.split, after.split, nameOf);
  }
  return changes;
}

function splitChange(
  from: ExpenseSplit,
  to: ExpenseSplit,
  nameOf: (id: string) => string,
): SplitChange {
  const old = partsOf(from);
  const now = partsOf(to);
  const someNames = (ids: string[]) => ({
    names: ids.slice(0, CHANGED_NAMES_MAX).map(nameOf),
    more: Math.max(0, ids.length - CHANGED_NAMES_MAX),
  });

  // Another mode gives every value another meaning: the mode says enough.
  const changes: PartChange[] = [];
  if (from.mode === to.mode) {
    for (const [id, part] of now) {
      const was = old.get(id);
      if (!was) continue;
      const name = nameOf(id);
      if (
        was.value !== null &&
        part.value !== null &&
        was.value !== part.value
      ) {
        changes.push({
          name,
          from: was.value.toString(),
          to: part.value.toString(),
        });
      }
      if (was.note !== part.note) changes.push({ name, note: "changed" });
    }
  }
  return {
    from: { mode: from.mode, count: old.size },
    to: { mode: to.mode, count: now.size },
    added: someNames([...now.keys()].filter((id) => !old.has(id))),
    removed: someNames([...old.keys()].filter((id) => !now.has(id))),
    parts: {
      changes: changes.slice(0, CHANGED_PARTS_MAX),
      more: Math.max(0, changes.length - CHANGED_PARTS_MAX),
    },
  };
}
