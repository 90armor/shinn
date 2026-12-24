import { describe, expect, it } from "vitest";
import {
  describeActivity,
  describeChanges,
  mergeActivity,
  UNREADABLE_ACTIVITY_TEXT,
} from "./activityView";
import type { ActivityEntry, ExpenseChanges } from "./schema";
import type { ActivityPage } from "./service";

describe("describeActivity", () => {
  it("group.created names the group", () => {
    expect(
      describeActivity(
        { kind: "group.created", data: { name: "ပုဂံ ခရီးစဉ်" } },
        "MMK",
      ),
    ).toBe("Created the group “ပုဂံ ခရီးစဉ်”");
  });

  it("group.renamed shows the old and the new name", () => {
    expect(
      describeActivity(
        { kind: "group.renamed", data: { from: "Trip", to: "ပုဂံ ခရီးစဉ်" } },
        "MMK",
      ),
    ).toBe("Renamed the group “Trip” → “ပုဂံ ခရီးစဉ်”");
  });

  it("member.added and member.removed name the member", () => {
    expect(
      describeActivity(
        { kind: "member.added", data: { name: "အောင်အောင်" } },
        "MMK",
      ),
    ).toBe("Added member အောင်အောင်");
    expect(
      describeActivity(
        { kind: "member.removed", data: { name: "Bo Bo" } },
        "MMK",
      ),
    ).toBe("Removed member Bo Bo");
  });

  it("member.renamed shows the old and the new name", () => {
    expect(
      describeActivity(
        { kind: "member.renamed", data: { from: "Aung", to: "အောင်အောင်" } },
        "MMK",
      ),
    ).toBe("Renamed member Aung → အောင်အောင်");
  });

  it("expense.added shows description, amount in the group's currency, payer and count", () => {
    expect(
      describeActivity(
        {
          kind: "expense.added",
          data: {
            description: "Dinner",
            amount: "45500",
            payer: "Bo Bo",
            participantCount: 3,
          },
        },
        "MMK",
      ),
    ).toBe("Added expense “Dinner” 45,500 MMK — paid by Bo Bo, shared by 3");
  });

  it("expense.added without a description, shared by one member", () => {
    expect(
      describeActivity(
        {
          kind: "expense.added",
          data: {
            description: null,
            amount: "1234",
            payer: "Aung",
            participantCount: 1,
          },
        },
        "USD",
      ),
    ).toBe("Added an expense of 12.34 USD — paid by Aung, shared by 1");
  });

  it("payment.recorded shows who paid whom and how much", () => {
    expect(
      describeActivity(
        {
          kind: "payment.recorded",
          data: { from: "Bo Bo", to: "Aung", amount: "23667" },
        },
        "MMK",
      ),
    ).toBe("Recorded a payment: Bo Bo paid Aung 23,667 MMK");
  });

  it("an unreadable row gets a generic text", () => {
    expect(UNREADABLE_ACTIVITY_TEXT).toBe("A change was recorded");
    expect(describeActivity(null, "MMK")).toBe(UNREADABLE_ACTIVITY_TEXT);
  });
});

describe("describeActivity: expense.updated and expense.deleted", () => {
  const updated = (data: Record<string, unknown>) => ({
    kind: "expense.updated" as const,
    data: {
      description: "Dinner",
      amount: "50000",
      payer: "Bo Bo",
      participantCount: 3,
      before: { description: "Dinner", amount: "45500" },
      ...data,
    },
  });

  it("shows the amount change with an arrow", () => {
    expect(describeActivity(updated({}), "MMK")).toBe(
      "Edited expense “Dinner”: 45,500 MMK → 50,000 MMK — paid by Bo Bo, shared by 3",
    );
  });

  it("shows only the new amount when it did not change", () => {
    expect(
      describeActivity(
        updated({ before: { description: "Dinner", amount: "50000" } }),
        "MMK",
      ),
    ).toBe("Edited expense “Dinner” 50,000 MMK — paid by Bo Bo, shared by 3");
  });

  it("shows a renamed description, and no description as an expense", () => {
    expect(
      describeActivity(
        updated({ before: { description: "Dinnr", amount: "50000" } }),
        "MMK",
      ),
    ).toBe(
      "Edited expense “Dinnr” → “Dinner” 50,000 MMK — paid by Bo Bo, shared by 3",
    );
    expect(
      describeActivity(
        updated({
          description: null,
          before: { description: null, amount: "50000" },
        }),
        "MMK",
      ),
    ).toBe("Edited an expense of 50,000 MMK — paid by Bo Bo, shared by 3");
  });

  it("shows a description added or removed as (no description)", () => {
    expect(
      describeActivity(
        updated({
          description: null,
          before: { description: "Dinner", amount: "50000" },
        }),
        "MMK",
      ),
    ).toBe(
      "Edited expense “Dinner” → (no description) 50,000 MMK — paid by Bo Bo, shared by 3",
    );
    expect(
      describeActivity(
        updated({ before: { description: null, amount: "50000" } }),
        "MMK",
      ),
    ).toBe(
      "Edited expense (no description) → “Dinner” 50,000 MMK — paid by Bo Bo, shared by 3",
    );
  });

  it("shows an amount change on an expense without a description", () => {
    expect(
      describeActivity(
        updated({
          description: null,
          before: { description: null, amount: "45500" },
        }),
        "MMK",
      ),
    ).toBe(
      "Edited an expense: 45,500 MMK → 50,000 MMK — paid by Bo Bo, shared by 3",
    );
  });

  it("expense.deleted shows what was deleted", () => {
    expect(
      describeActivity(
        {
          kind: "expense.deleted",
          data: {
            description: "Dinner",
            amount: "45500",
            payer: "Bo Bo",
            participantCount: 3,
          },
        },
        "MMK",
      ),
    ).toBe("Deleted expense “Dinner” 45,500 MMK — paid by Bo Bo, shared by 3");
    expect(
      describeActivity(
        {
          kind: "expense.deleted",
          data: {
            description: null,
            amount: "1234",
            payer: "Aung",
            participantCount: 1,
          },
        },
        "USD",
      ),
    ).toBe("Deleted an expense of 12.34 USD — paid by Aung, shared by 1");
  });
});

describe("describeActivity: payment.undone", () => {
  it("shows which payment was undone", () => {
    expect(
      describeActivity(
        {
          kind: "payment.undone",
          data: { from: "Bo Bo", to: "Aung", amount: "23667" },
        },
        "MMK",
      ),
    ).toBe("Undid a payment: Bo Bo paid Aung 23,667 MMK");
  });
});

describe("describeActivity: group.restored", () => {
  it("names the group", () => {
    expect(
      describeActivity(
        { kind: "group.restored", data: { name: "Trip" } },
        "MMK",
      ),
    ).toBe("Restored the group “Trip”");
  });
});

describe("describeActivity: expense.restored", () => {
  it("shows what came back", () => {
    const restored = (description: string | null) => ({
      kind: "expense.restored" as const,
      data: {
        description,
        amount: "45500",
        payer: "Bo Bo",
        participantCount: 3,
      },
    });
    expect(describeActivity(restored("Dinner"), "MMK")).toBe(
      "Restored expense “Dinner” 45,500 MMK — paid by Bo Bo, shared by 3",
    );
    expect(describeActivity(restored(null), "MMK")).toBe(
      "Restored an expense of 45,500 MMK — paid by Bo Bo, shared by 3",
    );
  });
});

describe("an edited expense with what changed", () => {
  type Updated = Extract<ActivityEntry, { kind: "expense.updated" }>;
  type SplitChange = Exclude<
    NonNullable<ExpenseChanges["split"]>,
    "unreadable"
  >;
  const NONE = { names: [], more: 0 };

  const edited = (
    changes: ExpenseChanges,
    data: Partial<Updated["data"]> = {},
  ): Updated => ({
    kind: "expense.updated",
    data: {
      description: "Dinner",
      amount: "50000",
      payer: "Aung",
      participantCount: 3,
      before: { description: "Dinner", amount: "50000" },
      changes,
      ...data,
    },
  });
  const split = (change: Partial<SplitChange>): ExpenseChanges => ({
    split: {
      from: { mode: "equal", count: 3 },
      to: { mode: "equal", count: 3 },
      added: NONE,
      removed: NONE,
      parts: { changes: [], more: 0 },
      ...change,
    },
  });
  const lines = (entry: ActivityEntry | null, currency = "MMK" as const) =>
    describeChanges(entry, currency).map(({ label, from, to }) =>
      from === null ? `${label}: ${to}` : `${label}: ${from} → ${to}`,
    );

  it("shows the payer change", () => {
    expect(lines(edited({ payer: { from: "Su", to: "Aung" } }))).toEqual([
      "Paid by: Su → Aung",
    ]);
  });

  it("is titled by its description, or its amount without one", () => {
    expect(describeActivity(edited({}), "MMK")).toBe("Edited expense “Dinner”");
    expect(describeActivity(edited({}, { description: null }), "MMK")).toBe(
      "Edited an expense of 50,000 MMK",
    );
  });

  it("lists every changed part in the form's order", () => {
    expect(
      lines(
        edited(
          {
            payer: { from: "Su", to: "Aung" },
            date: { from: "2026-12-21", to: "2026-12-22" },
            ...split({
              to: { mode: "exact", count: 4 },
              added: { names: ["Chit"], more: 0 },
            }),
          },
          { before: { description: null, amount: "45000" } },
        ),
      ),
    ).toEqual([
      "Amount: 45,000 → 50,000 MMK",
      "Date: 21 Dec 2026 → 22 Dec 2026",
      "Description: (none) → Dinner",
      "Paid by: Su → Aung",
      "Split: equally → by amount",
      "Shared by: 3 → 4 people (Chit added)",
    ]);
  });

  it("names who joined and left, with the count once when it is the same", () => {
    expect(
      lines(
        edited(
          split({
            added: { names: ["Chit"], more: 0 },
            removed: { names: ["Su"], more: 0 },
          }),
        ),
      ),
    ).toEqual(["Shared by: 3 people (Chit added, Su removed)"]);
    expect(
      lines(
        edited(
          split({
            to: { mode: "equal", count: 1 },
            removed: { names: ["Su", "Bo Bo"], more: 0 },
          }),
        ),
      ),
    ).toEqual(["Shared by: 3 → 1 person (Su and Bo Bo removed)"]);
    expect(
      lines(
        edited(
          split({
            to: { mode: "equal", count: 8 },
            added: { names: ["A", "B", "C"], more: 2 },
          }),
        ),
      ),
    ).toEqual(["Shared by: 3 → 8 people (A, B, C and 2 more added)"]);
  });

  it("shows changed amounts in the group's currency, notes without text, and the rest as a count", () => {
    const exact = { mode: "exact", count: 3 } as const;
    expect(
      lines(
        edited(
          split({
            from: exact,
            to: exact,
            parts: {
              changes: [
                { name: "Aung", from: "3000", to: "3500" },
                { name: "Su", note: "changed" },
              ],
              more: 1,
            },
          }),
        ),
      ),
    ).toEqual([
      "Aung’s part: 3,000 → 3,500 MMK",
      "Su’s note: changed",
      "More: 1 other change",
    ]);
  });

  it("shows changed share counts", () => {
    const shares = { mode: "shares", count: 2 } as const;
    expect(
      lines(
        edited(
          split({
            from: shares,
            to: shares,
            parts: {
              changes: [
                { name: "Aung", from: "1", to: "2" },
                { name: "Su", from: "2", to: "1" },
              ],
              more: 3,
            },
          }),
        ),
      ),
    ).toEqual([
      "Aung’s part: 1 → 2 shares",
      "Su’s part: 2 → 1 share",
      "More: 3 other changes",
    ]);
  });

  it("says only that the split changed when the old one could not be read", () => {
    expect(lines(edited({ split: "unreadable" }))).toEqual(["Split: changed"]);
  });

  it("has no lines for an edit written before this, or any other entry", () => {
    const old = edited({}, { before: { description: "X", amount: "1" } });
    expect(
      lines({ ...old, data: { ...old.data, changes: undefined } }),
    ).toEqual([]);
    expect(lines(null)).toEqual([]);
    expect(lines({ kind: "member.added", data: { name: "Su" } })).toEqual([]);
  });
});

describe("mergeActivity", () => {
  const page = (ids: number[], hasOlder: boolean): ActivityPage => ({
    activities: ids.map((id) => ({
      id: `${id}`,
      createdAt: new Date(id * 1000),
      entry: null,
    })),
    hasOlder,
  });

  it("is the latest page until older ones are loaded", () => {
    const latest = page([3, 2], true);
    expect(mergeActivity(latest, null)).toEqual(latest);
  });

  it("puts new entries over the loaded ones, once each, and keeps what the loaded ones say about older", () => {
    const loaded = page([4, 3, 2, 1], false);
    expect(mergeActivity(page([5, 4, 3], true), loaded)).toEqual(
      page([5, 4, 3, 2, 1], false),
    );
  });

  it("joins or drops an answer that comes after the page refreshed, by what was shown when it was asked", () => {
    // Asked with 4 and 3 on screen: the answer holds those and the older ones.
    const answer = page([4, 3, 2, 1], true);
    expect(mergeActivity(page([5, 4], true), answer)).toEqual(
      page([5, 4, 3, 2, 1], true),
    );
    const refreshed = page([7, 6], true);
    expect(mergeActivity(refreshed, answer)).toEqual(refreshed);
  });

  it("drops the loaded ones when entries between the two are missing", () => {
    const latest = page([9, 8, 7], true);
    expect(mergeActivity(latest, page([4, 3, 2, 1], false))).toEqual(latest);
  });
});
