import { describe, expect, it } from "vitest";
import type { ExpenseSplit } from "@/lib/split";
import { expenseChanges, type ChangeableExpense } from "./expenseChanges";

const NAMES = new Map(
  ["Aung", "Su", "Chit", "Mya", "Kyaw", "Bo", "Zaw"].map((name) => [
    name.toLowerCase(),
    name,
  ]),
);
const equal = (...participantIds: string[]): ExpenseSplit => ({
  mode: "equal",
  participantIds,
});
const exact = (
  ...parts: [id: string, value: bigint, note?: string | null][]
): ExpenseSplit => ({
  mode: "exact",
  parts: parts.map(([participantId, value, note = null]) => ({
    participantId,
    value,
    note,
  })),
});
const shares = (...parts: [id: string, value: bigint][]): ExpenseSplit => ({
  mode: "shares",
  parts: parts.map(([participantId, value]) => ({ participantId, value })),
});

const BASE: ChangeableExpense = {
  payerId: "su",
  date: "2026-12-21",
  split: equal("aung", "su"),
};
const NONE = { names: [], more: 0 };
const NO_PARTS = { changes: [], more: 0 };

const splitChange = (from: ExpenseSplit | null, to: ExpenseSplit) =>
  expenseChanges({ ...BASE, split: from }, { ...BASE, split: to }, NAMES).split;

describe("expenseChanges", () => {
  it("is empty when only the description or the amount changed", () => {
    expect(expenseChanges(BASE, { ...BASE }, NAMES)).toEqual({});
  });

  it("holds the old and the new payer by name", () => {
    expect(expenseChanges(BASE, { ...BASE, payerId: "aung" }, NAMES)).toEqual({
      payer: { from: "Su", to: "Aung" },
    });
  });

  it("holds the old and the new date", () => {
    expect(
      expenseChanges(BASE, { ...BASE, date: "2026-12-22" }, NAMES),
    ).toEqual({ date: { from: "2026-12-21", to: "2026-12-22" } });
  });

  it("names the people added and removed", () => {
    expect(splitChange(equal("aung", "su"), equal("su", "chit"))).toEqual({
      from: { mode: "equal", count: 2 },
      to: { mode: "equal", count: 2 },
      added: { names: ["Chit"], more: 0 },
      removed: { names: ["Aung"], more: 0 },
      parts: NO_PARTS,
    });
  });

  it("does not count another order as a change", () => {
    expect(splitChange(equal("aung", "su"), equal("su", "aung"))).toBe(
      undefined,
    );
  });

  it("names at most 3 people and counts the rest", () => {
    expect(
      splitChange(
        equal("aung"),
        equal("aung", "su", "chit", "mya", "kyaw", "bo"),
      ),
    ).toMatchObject({ added: { names: ["Su", "Chit", "Mya"], more: 2 } });
  });

  it("holds the changed amounts, and that a note changed but not its text", () => {
    const change = splitChange(
      exact(["aung", 3000n], ["su", 3500n, "Latte"], ["chit", 100n]),
      exact(["aung", 3500n], ["su", 3000n, "Mocha"], ["chit", 100n]),
    );
    expect(change).toEqual({
      from: { mode: "exact", count: 3 },
      to: { mode: "exact", count: 3 },
      added: NONE,
      removed: NONE,
      parts: {
        changes: [
          { name: "Aung", from: "3000", to: "3500" },
          { name: "Su", from: "3500", to: "3000" },
          { name: "Su", note: "changed" },
        ],
        more: 0,
      },
    });
    expect(JSON.stringify(change)).not.toMatch(/Latte|Mocha/);
  });

  it("holds the changed share counts", () => {
    expect(
      splitChange(
        shares(["aung", 1n], ["su", 1n]),
        shares(["aung", 2n], ["su", 1n]),
      ),
    ).toMatchObject({
      parts: { changes: [{ name: "Aung", from: "1", to: "2" }], more: 0 },
    });
  });

  it("holds at most 4 changed parts and counts the rest", () => {
    const ids = ["aung", "su", "chit", "mya", "kyaw", "bo"];
    const change = splitChange(
      shares(...ids.map((id): [string, bigint] => [id, 1n])),
      shares(...ids.map((id): [string, bigint] => [id, 2n])),
    );
    expect(change).toMatchObject({
      parts: { changes: { length: 4 }, more: 2 },
    });
  });

  it("holds no parts when the mode changed: the values mean something else", () => {
    expect(
      splitChange(
        shares(["aung", 1n], ["su", 2n]),
        exact(["aung", 100n], ["su", 200n]),
      ),
    ).toEqual({
      from: { mode: "shares", count: 2 },
      to: { mode: "exact", count: 2 },
      added: NONE,
      removed: NONE,
      parts: NO_PARTS,
    });
  });

  it("says when the old split could not be read", () => {
    expect(splitChange(null, equal("su"))).toBe("unreadable");
  });
});
