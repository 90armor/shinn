import { describe, expect, it } from "vitest";
import { repeatChoices } from "./repeatChoices";
import type { Expense } from "./service";

function expense(id: string, description: string | null): Expense {
  return {
    id,
    description,
    date: "2026-12-11",
    amount: { amount: 1000n, currency: "MMK" },
    payer: { id: "m-1", name: "Aung" },
    participants: [{ id: "m-1", name: "Aung" }],
    split: { mode: "equal", participantIds: ["m-1"] },
  };
}

const ids = (expenses: readonly Expense[]) => expenses.map((e) => e.id);

describe("repeatChoices", () => {
  it("is empty for no expenses", () => {
    expect(repeatChoices([])).toEqual([]);
  });

  it("keeps one row per description: the first (newest) copy, in list order", () => {
    const list = [
      expense("e-5", "Coffee"),
      expense("e-4", "Lunch"),
      expense("e-3", "Coffee"),
      expense("e-2", "Taxi"),
      expense("e-1", "Lunch"),
    ];
    expect(ids(repeatChoices(list))).toEqual(["e-5", "e-4", "e-2"]);
  });

  it("matches descriptions ignoring case and outer spaces", () => {
    const list = [
      expense("e-3", "coffee "),
      expense("e-2", "Coffee"),
      expense("e-1", " COFFEE"),
    ];
    expect(ids(repeatChoices(list))).toEqual(["e-3"]);
  });

  it("treats expenses with no description as one description", () => {
    const list = [
      expense("e-3", null),
      expense("e-2", "Taxi"),
      expense("e-1", null),
    ];
    expect(ids(repeatChoices(list))).toEqual(["e-3", "e-2"]);
  });

  it("returns the expenses themselves, unchanged", () => {
    const list = [expense("e-1", "Taxi")];
    expect(repeatChoices(list)[0]).toBe(list[0]);
  });
});
