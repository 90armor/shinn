import { describe, expect, it } from "vitest";
import { personShares, splitLong, splitShort } from "./expenseSummary";
import type { Expense } from "./service";

const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };
const CHIT = { id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f", name: "Chit" };

const EQUAL: Expense = {
  id: "4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a",
  description: "Dinner",
  date: "2026-12-05",
  amount: { amount: 1000n, currency: "MMK" },
  payer: AUNG,
  participants: [AUNG, BO_BO, CHIT],
  split: { mode: "equal", participantIds: [AUNG.id, BO_BO.id, CHIT.id] },
};
const EXACT: Expense = {
  ...EQUAL,
  participants: [AUNG, BO_BO],
  split: {
    mode: "exact",
    parts: [
      { participantId: AUNG.id, value: 600n, note: "Latte" },
      { participantId: BO_BO.id, value: 400n, note: null },
    ],
  },
};
const SHARES: Expense = {
  ...EQUAL,
  split: {
    mode: "shares",
    parts: [
      { participantId: AUNG.id, value: 1n },
      { participantId: BO_BO.id, value: 1n },
      { participantId: CHIT.id, value: 2n },
    ],
  },
};

describe("splitShort", () => {
  it("says how many ways an equal split goes, or who alone it is for", () => {
    expect(splitShort(EQUAL)).toBe("split 3 ways");
    expect(
      splitShort({
        ...EQUAL,
        participants: [BO_BO],
        split: { mode: "equal", participantIds: [BO_BO.id] },
      }),
    ).toBe("for Bo Bo");
  });

  it("names exact and shares splits by their kind", () => {
    expect(splitShort(EXACT)).toBe("split by amount");
    expect(splitShort(SHARES)).toBe("split by shares");
  });
});

describe("splitLong", () => {
  it("names the kind and the number of people", () => {
    expect(splitLong(EQUAL)).toBe("Split equally · 3 people");
    expect(splitLong(EXACT)).toBe("Split by amount · 2 people");
    expect(splitLong(SHARES)).toBe("Split by shares · 3 people");
    expect(
      splitLong({
        ...EQUAL,
        participants: [AUNG],
        split: { mode: "equal", participantIds: [AUNG.id] },
      }),
    ).toBe("Split equally · 1 person");
  });
});

describe("personShares", () => {
  it("gives an equal split's parts as the balance counts them, in member order", () => {
    // 1000 / 3: the 1 left over goes to the lowest id (Aung).
    expect(
      personShares(EQUAL).map((p) => [p.member.name, p.share.amount, p.detail]),
    ).toEqual([
      ["Aung", 334n, null],
      ["Bo Bo", 333n, null],
      ["Chit", 333n, null],
    ]);
  });

  it("gives an exact split's amounts with each note", () => {
    expect(
      personShares(EXACT).map((p) => [p.member.name, p.share.amount, p.detail]),
    ).toEqual([
      ["Aung", 600n, "Latte"],
      ["Bo Bo", 400n, null],
    ]);
  });

  it("gives a shares split's amounts with each share count", () => {
    expect(
      personShares(SHARES).map((p) => [
        p.member.name,
        p.share.amount,
        p.detail,
      ]),
    ).toEqual([
      ["Aung", 250n, "1 share"],
      ["Bo Bo", 250n, "1 share"],
      ["Chit", 500n, "2 shares"],
    ]);
  });
});
