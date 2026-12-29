import { describe, expect, it } from "vitest";
import { overviewPill, toGroupOverview } from "./groupOverview";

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
        members: [
          { id: "aung", net: mmk(9000n) },
          { id: "su", net: mmk(-8000n) },
          { id: "may", net: mmk(-1000n) },
          { id: "bo", net: mmk(0n) },
        ],
      }),
    ).toEqual({
      summary: "MMK · 4 members · 188,000 spent",
      status: "settle",
      toSettle: 3,
      standings: {
        aung: { status: "settled", label: "You get back 9,000 MMK" },
        su: { status: "settle", label: "You owe 8,000 MMK" },
        may: { status: "settle", label: "You owe 1,000 MMK" },
        bo: { status: "settled", label: "You're settled up" },
      },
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
        members: [],
      }),
    ).toEqual({
      summary: "USD · 1 member · 12.50 spent",
      status: "settled",
      toSettle: 0,
      standings: {},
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
        members: [
          { id: "aung", net: mmk(500n) },
          { id: "su", net: mmk(-500n) },
        ],
      }),
    ).toEqual({
      summary: "MMK · 2 members",
      status: "settle",
      toSettle: 1,
      standings: {
        aung: { status: "settled", label: "You get back 500 MMK" },
        su: { status: "settle", label: "You owe 500 MMK" },
      },
    });
  });

  it("is settled when payments squared up and every expense was then deleted", () => {
    expect(
      toGroupOverview({
        currency: "MMK",
        memberCount: 2,
        expenseAmounts: [],
        settlements: [{}, {}],
        transferCount: 0,
        members: [],
      }),
    ).toEqual({
      summary: "MMK · 2 members",
      status: "settled",
      toSettle: 0,
      standings: {},
    });
  });

  it("is empty with no expenses and no payments", () => {
    expect(
      toGroupOverview({
        currency: "MMK",
        memberCount: 6,
        expenseAmounts: [],
        settlements: [],
        transferCount: 0,
        members: [],
      }),
    ).toEqual({
      summary: "MMK · 6 members",
      status: "empty",
      toSettle: 0,
      standings: {},
    });
  });
});

describe("overviewPill", () => {
  const base = { summary: "MMK · 2 members", standings: {} };
  const toSettle3 = {
    ...base,
    status: "settle",
    toSettle: 3,
    standings: {
      su: { status: "settle", label: "You owe 500 MMK" },
      aung: { status: "settled", label: "You get back 500 MMK" },
    },
  } as const;

  it("says what this device's person owes or gets back", () => {
    expect(overviewPill(toSettle3, "su")).toEqual({
      status: "settle",
      label: "You owe 500 MMK",
    });
    expect(overviewPill(toSettle3, "aung")).toEqual({
      status: "settled",
      label: "You get back 500 MMK",
    });
  });

  it.each([
    ["not answered", undefined],
    ["the question was hidden", null],
    ["that member was removed since", "gone"],
    ["a name every object has", "constructor"],
  ])("counts the payments to make when %s", (_when, me) => {
    expect(overviewPill(toSettle3, me)).toEqual({
      status: "settle",
      label: "3 to settle",
    });
  });

  it("names a group with nothing to settle, whoever you are", () => {
    expect(
      overviewPill({ ...base, status: "settled", toSettle: 0 }, "su"),
    ).toEqual({ status: "settled", label: "Settled up" });
    expect(
      overviewPill({ ...base, status: "empty", toSettle: 0 }, "su"),
    ).toEqual({ status: "empty", label: "No expenses yet" });
  });
});
