import { describe, expect, it } from "vitest";
import { overviewStatusLabel, toGroupOverview } from "./groupOverview";

const mmk = (amount: bigint) => ({ amount, currency: "MMK" as const });

describe("toGroupOverview", () => {
  it("uses the group header's line and counts the payments still to make", () => {
    expect(
      toGroupOverview({
        currency: "MMK",
        memberCount: 4,
        expenseAmounts: [mmk(120000n), mmk(68000n)],
        settlements: [{}],
        transferCount: 3,
      }),
    ).toEqual({
      summary: "MMK · 4 members · 188,000 spent",
      status: "settle",
      toSettle: 3,
    });
  });

  it("is settled when expenses leave no payment to make", () => {
    expect(
      toGroupOverview({
        currency: "USD",
        memberCount: 1,
        expenseAmounts: [{ amount: 1250n, currency: "USD" }],
        settlements: [],
        transferCount: 0,
      }),
    ).toEqual({
      summary: "USD · 1 member · 12.50 spent",
      status: "settled",
      toSettle: 0,
    });
  });

  it("counts payments left after every expense was deleted (not empty)", () => {
    expect(
      toGroupOverview({
        currency: "MMK",
        memberCount: 2,
        expenseAmounts: [],
        settlements: [{}],
        transferCount: 1,
      }),
    ).toEqual({ summary: "MMK · 2 members", status: "settle", toSettle: 1 });
  });

  it("is settled when payments squared up and every expense was then deleted", () => {
    expect(
      toGroupOverview({
        currency: "MMK",
        memberCount: 2,
        expenseAmounts: [],
        settlements: [{}, {}],
        transferCount: 0,
      }),
    ).toEqual({ summary: "MMK · 2 members", status: "settled", toSettle: 0 });
  });

  it("is empty with no expenses and no payments", () => {
    expect(
      toGroupOverview({
        currency: "MMK",
        memberCount: 6,
        expenseAmounts: [],
        settlements: [],
        transferCount: 0,
      }),
    ).toEqual({ summary: "MMK · 6 members", status: "empty", toSettle: 0 });
  });
});

describe("overviewStatusLabel", () => {
  it("names the payments to make, or the state", () => {
    const base = { summary: "MMK · 2 members" };
    expect(
      overviewStatusLabel({ ...base, status: "settle", toSettle: 1 }),
    ).toBe("1 to settle");
    expect(
      overviewStatusLabel({ ...base, status: "settle", toSettle: 3 }),
    ).toBe("3 to settle");
    expect(
      overviewStatusLabel({ ...base, status: "settled", toSettle: 0 }),
    ).toBe("Settled up");
    expect(overviewStatusLabel({ ...base, status: "empty", toSettle: 0 })).toBe(
      "No expenses yet",
    );
  });
});
