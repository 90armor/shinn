import { describe, expect, it } from "vitest";
import {
  expenseVersion,
  splitVersion,
  type VersionedExpense,
} from "./expenseVersion";

const EXPENSE: VersionedExpense = {
  payerId: "m-1",
  amount: 1234n,
  description: "Dinner",
  date: "2026-12-05",
  split: { mode: "equal", participantIds: ["m-1", "m-2"] },
};
const exact = (
  parts: { participantId: string; value: bigint; note?: string | null }[],
): VersionedExpense => ({ ...EXPENSE, split: { mode: "exact", parts } });
const A = { participantId: "m-1", value: 1000n };
const B = { participantId: "m-2", value: 234n };

describe("splitVersion", () => {
  it("tells splits apart by mode, people and values, not by order", () => {
    const equal = splitVersion({
      mode: "equal",
      participantIds: ["m-1", "m-2"],
    });
    expect(
      splitVersion({ mode: "equal", participantIds: ["m-2", "m-1"] }),
    ).toBe(equal);
    expect(splitVersion({ mode: "equal", participantIds: ["m-1"] })).not.toBe(
      equal,
    );
    expect(splitVersion({ mode: "shares", parts: [A, B] })).not.toBe(
      splitVersion({ mode: "exact", parts: [A, B] }),
    );
  });
});

describe("expenseVersion", () => {
  it("is the same in any order of people, and for a missing or null note", () => {
    expect(
      expenseVersion({
        ...EXPENSE,
        split: { mode: "equal", participantIds: ["m-2", "m-1"] },
      }),
    ).toBe(expenseVersion(EXPENSE));
    expect(expenseVersion(exact([B, { ...A, note: null }]))).toBe(
      expenseVersion(exact([A, B])),
    );
  });

  it.each<[string, Partial<VersionedExpense>]>([
    ["payer", { payerId: "m-2" }],
    ["amount", { amount: 1235n }],
    ["description", { description: "Lunch" }],
    ["no description", { description: null }],
    ["date", { date: "2026-12-06" }],
    ["people", { split: { mode: "equal", participantIds: ["m-1"] } }],
    [
      "mode",
      {
        split: {
          mode: "shares",
          parts: [
            { participantId: "m-1", value: 1n },
            { participantId: "m-2", value: 1n },
          ],
        },
      },
    ],
  ])("differs when the %s differs", (_, change) => {
    expect(expenseVersion({ ...EXPENSE, ...change })).not.toBe(
      expenseVersion(EXPENSE),
    );
  });

  it("differs by an exact value, a note, and a mode with the same values", () => {
    const base = expenseVersion(exact([A, B]));
    expect(expenseVersion(exact([{ ...A, value: 999n }, B]))).not.toBe(base);
    expect(expenseVersion(exact([{ ...A, note: "Tea" }, B]))).not.toBe(base);
    expect(
      expenseVersion({
        ...EXPENSE,
        split: { mode: "shares", parts: [A, B] },
      }),
    ).not.toBe(base);
  });

  it("does not mix up text that looks like the format", () => {
    expect(
      expenseVersion({ ...EXPENSE, description: 'a","b', date: "c" }),
    ).not.toBe(expenseVersion({ ...EXPENSE, description: "a", date: 'b","c' }));
    expect(expenseVersion({ ...EXPENSE, description: "null" })).not.toBe(
      expenseVersion({ ...EXPENSE, description: null }),
    );
  });
});
