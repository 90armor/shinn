import { describe, expect, it } from "vitest";
import { conflictLines, mergeEdit } from "./editConflict";
import {
  initialEditExpenseFormState,
  shareRowValue,
  splitRowValue,
  type EditExpenseFormValues,
} from "./formState";
import type { Expense } from "./service";

const GROUP_ID = "g-1";
const AUNG = { id: "m-1", name: "Aung" };
const SU = { id: "m-2", name: "Su" };
const CHIT = { id: "m-3", name: "Chit" };

const BASE: Expense = {
  id: "e-1",
  description: "Dinner",
  date: "2026-12-05",
  amount: { amount: 30000n, currency: "MMK" },
  payer: SU,
  participants: [AUNG, SU],
  split: { mode: "equal", participantIds: [AUNG.id, SU.id] },
};
/** People and split together, as listExpenses gives them. */
const exact = (
  aung: bigint,
  su: bigint,
  note: string | null = null,
): Partial<Expense> => ({
  split: {
    mode: "exact",
    parts: [
      { participantId: AUNG.id, value: aung, note },
      { participantId: SU.id, value: su, note: null },
    ],
  },
});
const shares = (aung: bigint, su: bigint): Partial<Expense> => ({
  split: {
    mode: "shares",
    parts: [
      { participantId: AUNG.id, value: aung },
      { participantId: SU.id, value: su },
    ],
  },
});

/**
 * What the browser posts for a form opened on `expense` and then changed by
 * `edit`: one row per member (Chit does not share), in every mode's list.
 */
function posted(
  expense: Expense,
  edit: Partial<EditExpenseFormValues> = {},
): EditExpenseFormValues {
  const { values } = initialEditExpenseFormState(GROUP_ID, expense);
  const ids = [AUNG.id, SU.id, CHIT.id];
  return {
    ...values,
    timeZone: "Asia/Yangon",
    splitMemberIds: ids,
    exactAmounts: ids.map((id) => splitRowValue(values, "exactAmounts", id)),
    exactNotes: ids.map((id) => splitRowValue(values, "exactNotes", id)),
    shareCounts: ids.map((id) => shareRowValue(values, id)),
    ...edit,
  };
}

function conflict(
  theirs: Partial<Expense>,
  mine: Partial<EditExpenseFormValues> = {},
  from: Partial<Expense> = {},
) {
  const base = { ...BASE, ...from };
  return {
    base,
    current: { ...base, ...theirs },
    typed: posted(base, mine),
  };
}

const saved = (expense: Expense) =>
  initialEditExpenseFormState(GROUP_ID, expense).values;

describe("mergeEdit", () => {
  it("takes every part of theirs when the user changed nothing", () => {
    const theirs = {
      amount: { amount: 45000n, currency: "MMK" },
      description: "Lunch",
      date: "2026-12-06",
      payer: AUNG,
      ...exact(40000n, 5000n, "Beer"),
    } as const;
    const it = conflict(theirs);
    expect(mergeEdit(it)).toEqual({
      ...saved(it.current),
      timeZone: "Asia/Yangon",
    });
  });

  it("keeps what the user changed and takes the rest", () => {
    const merged = mergeEdit(
      conflict(
        { amount: { amount: 45000n, currency: "MMK" }, payer: AUNG },
        { description: "Dinner with Thida", date: "2026-12-04" },
      ),
    );
    expect(merged).toMatchObject({
      amount: "45,000",
      payerId: AUNG.id,
      description: "Dinner with Thida",
      date: "2026-12-04",
      participantIds: [AUNG.id, SU.id],
      splitMode: "equal",
    });
  });

  it("keeps the user's value when both changed the same part", () => {
    expect(
      mergeEdit(
        conflict(
          { amount: { amount: 45000n, currency: "MMK" }, payer: AUNG },
          { amount: "40,000", payerId: CHIT.id },
        ),
      ),
    ).toMatchObject({ amount: "40,000", payerId: CHIT.id });
  });

  it("bases the next save on the expense as saved now", () => {
    const it = conflict({ description: "Lunch" }, { amount: "1" });
    expect(mergeEdit(it).basedOn).toBe(saved(it.current).basedOn);
    expect(mergeEdit(it).basedOn).not.toBe(saved(it.base).basedOn);
  });

  it("does not take the same value typed another way for a change", () => {
    expect(
      mergeEdit(
        conflict(
          {
            amount: { amount: 45000n, currency: "MMK" },
            description: "Lunch",
          },
          { amount: "30000", description: " Dinner " },
        ),
      ),
    ).toMatchObject({ amount: "45,000", description: "Lunch" });
  });

  it("keeps an amount that can't be read, and a cleared description", () => {
    expect(
      mergeEdit(
        conflict(
          { amount: { amount: 45000n, currency: "MMK" }, description: "Lunch" },
          { amount: "abc", description: "" },
        ),
      ),
    ).toMatchObject({ amount: "abc", description: "" });
  });

  it.each([
    ["equal", {}],
    ["exact", exact(10000n, 20000n, "Latte")],
    ["shares", shares(2n, 1n)],
  ] as const)(
    "takes their split over an untouched %s one, and keeps the user's own",
    (_, from) => {
      const theirs: Partial<Expense> = {
        participants: [CHIT],
        split: { mode: "equal", participantIds: [CHIT.id] },
      };
      expect(mergeEdit(conflict(theirs, {}, from))).toMatchObject({
        splitMode: "equal",
        participantIds: [CHIT.id],
      });

      const mine = {
        splitMode: "shares",
        shareCounts: ["5", "", "1"],
      };
      const merged = mergeEdit(conflict(theirs, mine, from));
      expect(merged).toMatchObject({
        ...mine,
        splitMemberIds: [AUNG.id, SU.id, CHIT.id],
        participantIds: [AUNG.id, SU.id],
      });
    },
  );

  it.each([
    ["a note", { exactNotes: ["Tea", "", ""] }],
    ["an amount", { exactAmounts: ["9,000", "20,000", ""] }],
    ["a row that can't be read", { exactAmounts: ["x", "20,000", ""] }],
    ["a note with no amount", { exactNotes: ["Latte", "", "Tea"] }],
  ])("counts %s in an exact split as the user's change", (_, mine) => {
    expect(
      mergeEdit(
        conflict(exact(1n, 29999n), mine, exact(10000n, 20000n, "Latte")),
      ),
    ).toMatchObject(mine);
  });

  // The sum no longer fits, so Save says so: nothing is guessed.
  it("keeps one side's amount with the other side's exact rows, both ways", () => {
    const from = exact(10000n, 20000n);
    const amount = { amount: 45000n, currency: "MMK" } as const;
    expect(
      mergeEdit(
        conflict({ amount }, { exactAmounts: ["15,000", "15,000", ""] }, from),
      ),
    ).toMatchObject({
      amount: "45,000",
      exactAmounts: ["15,000", "15,000", ""],
    });
    expect(
      mergeEdit(
        conflict(
          { amount, ...exact(20000n, 25000n) },
          { amount: "31,000" },
          from,
        ),
      ),
    ).toMatchObject({ amount: "31,000", exactAmounts: ["20,000", "25,000"] });
  });
});

describe("conflictLines", () => {
  it("lists only what they changed, old to new, in the form's order", () => {
    expect(
      conflictLines(
        conflict(
          {
            amount: { amount: 45000n, currency: "MMK" },
            date: "2026-12-06",
            description: null,
            payer: AUNG,
            ...exact(40000n, 5000n),
          },
          {},
        ),
      ),
    ).toEqual([
      { label: "Amount", change: "30,000 → 45,000 MMK", kept: null },
      { label: "Date", change: "5 Dec 2026 → 6 Dec 2026", kept: null },
      { label: "Description", change: "Dinner → (none)", kept: null },
      { label: "Paid by", change: "Su → Aung", kept: null },
      { label: "Split", change: "2 ways → by amount", kept: null },
    ]);
    expect(conflictLines(conflict({}, { amount: "1" }))).toEqual([]);
  });

  it("says the user's own value is kept when both changed the same part", () => {
    const theirs = {
      amount: { amount: 45000n, currency: "MMK" },
      description: "Lunch",
      payer: AUNG,
    } as const;
    const kept = (mine: Partial<EditExpenseFormValues>) =>
      conflictLines(conflict(theirs, mine)).map((line) => line.kept);
    expect(
      kept({ amount: "40,000", description: "Tea", payerId: CHIT.id }),
    ).toEqual([
      "You typed 40,000. Yours is kept below.",
      "You typed Tea. Yours is kept below.",
      "Yours is kept below.",
    ]);
    // Cleared: there is no text to repeat.
    expect(kept({ description: " " })).toEqual([
      null,
      "Yours is kept below.",
      null,
    ]);
  });

  it("does not say so when both changed it to the same value", () => {
    expect(
      conflictLines(
        conflict(
          { amount: { amount: 45000n, currency: "MMK" } },
          { amount: "45000" },
        ),
      ),
    ).toEqual([{ label: "Amount", change: "30,000 → 45,000 MMK", kept: null }]);
  });

  it("points to the form when the short split words are the same", () => {
    expect(
      conflictLines(
        conflict(
          exact(20000n, 10000n),
          { exactAmounts: ["1", "29,999", ""] },
          exact(10000n, 20000n),
        ),
      ),
    ).toEqual([
      {
        label: "Split",
        change: "Changed. Check it below.",
        kept: "Yours is kept below.",
      },
    ]);
  });

  it("does not list a member's new name", () => {
    expect(
      conflictLines(conflict({ payer: { ...SU, name: "Su Su" } })),
    ).toEqual([]);
  });
});
