import { describe, expect, it } from "vitest";
import { expenseCounts } from "./expenseCounts";

const A = { id: "a" };
const B = { id: "b" };
const C = { id: "c" };

describe("expenseCounts", () => {
  it("counts each member once per expense, as payer or sharer", () => {
    const counts = expenseCounts([
      // A pays and shares: one count, not two.
      { payer: A, participants: [A, B] },
      // A pays for B only: A is still in it.
      { payer: A, participants: [B] },
      { payer: B, participants: [B, C] },
    ]);
    expect(counts.get("a")).toBe(2);
    expect(counts.get("b")).toBe(3);
    expect(counts.get("c")).toBe(1);
  });

  it("leaves out a member in no expense, and is empty with no expenses", () => {
    expect(expenseCounts([{ payer: A, participants: [A] }]).has("b")).toBe(
      false,
    );
    expect(expenseCounts([]).size).toBe(0);
  });
});
