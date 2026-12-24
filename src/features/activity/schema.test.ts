import { describe, expect, it } from "vitest";
import { activityEntrySchema, olderActivitySchema } from "./schema";

const EXPENSE = {
  kind: "expense.added",
  data: {
    description: "Dinner",
    amount: "123450",
    payer: "Aung",
    participantCount: 2,
  },
};
const PAYMENT = {
  kind: "payment.recorded",
  data: { from: "Bo Bo", to: "Aung", amount: "2366667" },
};

const valid = (value: unknown) => activityEntrySchema.safeParse(value).success;
const withData = (
  entry: { kind: string; data: object },
  data: Record<string, unknown>,
) => ({ ...entry, data: { ...entry.data, ...data } });

describe("activityEntrySchema", () => {
  it.each([
    ["group.created", { name: "ပုဂံ ခရီးစဉ်" }],
    ["group.restored", { name: "ပုဂံ ခရီးစဉ်" }],
    ["member.added", { name: "အောင်အောင်" }],
    ["member.removed", { name: "Bo Bo" }],
  ])("accepts %s with a name", (kind, data) => {
    expect(valid({ kind, data })).toBe(true);
  });

  it("accepts expense.added and payment.recorded snapshots", () => {
    expect(valid(EXPENSE)).toBe(true);
    expect(valid(withData(EXPENSE, { description: null }))).toBe(true);
    expect(valid(PAYMENT)).toBe(true);
  });

  it("rejects an unknown kind and a missing name", () => {
    expect(valid({ kind: "group.archived", data: { name: "X" } })).toBe(false);
    expect(valid({ kind: "member.added", data: {} })).toBe(false);
    expect(valid({ kind: "member.added", data: { name: 1 } })).toBe(false);
  });

  it.each([["1.5"], ["-5"], [""], ["1e3"], [" 1"], [5]])(
    "rejects amount %j (minor units as a digit string only)",
    (amount) => {
      expect(valid(withData(EXPENSE, { amount }))).toBe(false);
      expect(valid(withData(PAYMENT, { amount }))).toBe(false);
    },
  );

  it.each([[0], [-1], [1.5], ["2"]])(
    "rejects participantCount %j (a positive integer only)",
    (participantCount) => {
      expect(valid(withData(EXPENSE, { participantCount }))).toBe(false);
    },
  );

  it("rejects a description that is neither a string nor null", () => {
    expect(valid(withData(EXPENSE, { description: undefined }))).toBe(false);
    expect(valid(withData(EXPENSE, { description: 1 }))).toBe(false);
  });

  it("rejects a payment without both names", () => {
    expect(valid(withData(PAYMENT, { to: undefined }))).toBe(false);
    expect(valid(withData(PAYMENT, { from: null }))).toBe(false);
  });
});

describe("activityEntrySchema: expense.updated and expense.deleted", () => {
  const UPDATED = {
    kind: "expense.updated",
    data: {
      description: "Taxi",
      amount: "500000",
      payer: "Mya",
      participantCount: 3,
      before: { description: "Dinner", amount: "123450" },
    },
  };
  const DELETED = { ...EXPENSE, kind: "expense.deleted" };
  const RESTORED = { ...EXPENSE, kind: "expense.restored" };

  it("accepts both, and expense.restored", () => {
    expect(valid(UPDATED)).toBe(true);
    expect(valid(DELETED)).toBe(true);
    expect(valid(RESTORED)).toBe(true);
    expect(valid(withData(RESTORED, { amount: "1.5" }))).toBe(false);
    expect(
      valid(withData(UPDATED, { before: { description: null, amount: "1" } })),
    ).toBe(true);
  });

  it("checks the before snapshot of an update", () => {
    expect(valid(withData(UPDATED, { before: undefined }))).toBe(false);
    expect(
      valid(withData(UPDATED, { before: { description: "X", amount: "1.5" } })),
    ).toBe(false);
  });

  it("takes what an edit changed, or nothing (entries before that)", () => {
    const names = { names: [], more: 0 };
    const split = {
      from: { mode: "exact", count: 2 },
      to: { mode: "exact", count: 2 },
      added: names,
      removed: names,
      parts: {
        changes: [
          { name: "Su", from: "100", to: "200" },
          { name: "Su", note: "changed" },
        ],
        more: 0,
      },
    };
    const changes = (value: unknown) =>
      valid(withData(UPDATED, { changes: value }));
    expect(changes({})).toBe(true);
    expect(
      changes({
        payer: { from: "Su", to: "Mya" },
        date: { from: "2026-12-21", to: "2026-12-22" },
        split,
      }),
    ).toBe(true);
    expect(changes({ split: "unreadable" })).toBe(true);
    expect(changes({ payer: { from: "Su" } })).toBe(false);
    expect(
      changes({ split: { ...split, to: { mode: "percent", count: 2 } } }),
    ).toBe(false);
    expect(
      changes({
        split: {
          ...split,
          parts: { changes: [{ name: "Su", from: "1.5", to: "2" }], more: 0 },
        },
      }),
    ).toBe(false);
  });

  it("checks the deleted snapshot like expense.added", () => {
    expect(valid(withData(DELETED, { participantCount: 0 }))).toBe(false);
    expect(valid(withData(DELETED, { amount: "-1" }))).toBe(false);
  });
});

describe("activityEntrySchema: payment.undone", () => {
  const UNDONE = { ...PAYMENT, kind: "payment.undone" };

  it("accepts it and checks it like payment.recorded", () => {
    expect(valid(UNDONE)).toBe(true);
    expect(valid(withData(UNDONE, { amount: "1.5" }))).toBe(false);
    expect(valid(withData(UNDONE, { from: undefined }))).toBe(false);
  });
});

describe("activityEntrySchema: group.renamed", () => {
  const RENAMED = {
    kind: "group.renamed",
    data: { from: "Trip", to: "ပုဂံ ခရီးစဉ်" },
  };

  it("accepts the old and the new name", () => {
    expect(valid(RENAMED)).toBe(true);
  });

  it("rejects it without both names", () => {
    expect(valid(withData(RENAMED, { from: undefined }))).toBe(false);
    expect(valid(withData(RENAMED, { to: 1 }))).toBe(false);
    expect(valid({ kind: "group.renamed", data: { name: "X" } })).toBe(false);
  });
});

describe("activityEntrySchema: member.renamed", () => {
  const RENAMED = {
    kind: "member.renamed",
    data: { from: "Aung", to: "အောင်အောင်" },
  };

  it("accepts the old and the new name", () => {
    expect(valid(RENAMED)).toBe(true);
  });

  it("rejects it without both names", () => {
    expect(valid(withData(RENAMED, { to: undefined }))).toBe(false);
    expect(valid(withData(RENAMED, { from: 1 }))).toBe(false);
    expect(valid({ kind: "member.renamed", data: { name: "X" } })).toBe(false);
  });
});

describe("olderActivitySchema", () => {
  const GROUP = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
  const ENTRY = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
  const accepts = (input: unknown) =>
    olderActivitySchema.safeParse(input).success;

  it("takes a group id and an entry id, and nothing else in their place", () => {
    expect(accepts({ groupId: GROUP, beforeId: ENTRY })).toBe(true);
    expect(accepts({ groupId: "x", beforeId: ENTRY })).toBe(false);
    expect(accepts({ groupId: GROUP, beforeId: "x" })).toBe(false);
    expect(accepts({ groupId: GROUP })).toBe(false);
    expect(accepts(null)).toBe(false);
  });
});
