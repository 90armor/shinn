import { describe, expect, it } from "vitest";
import type { Expense } from "@/features/expense/service";
import type { Money } from "@/lib/money";
import { expenseSummaryText, whoPaysWhomSummaryText } from "./summaryText";

const LINK =
  "https://shinn.example/groups/6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const RULE = "━━━━━━━━━━━━━━";
const FOOTER = `${RULE}\nSplit with Shinn · ${LINK}`;

// Ids in name order, so the lib's id-sorted shares match member order.
const M1 = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "M1" };
const M2 = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "M2" };
const M3 = { id: "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f", name: "မြမြ" };

const usd = (amount: bigint): Money => ({ amount, currency: "USD" });
const mmk = (amount: bigint): Money => ({ amount, currency: "MMK" });

describe("expenseSummaryText", () => {
  it("exact split: each person with their note, then who pays the payer", () => {
    const expense: Expense = {
      id: "e1",
      description: "Coffee",
      date: "2026-12-15",
      amount: usd(870n),
      payer: M1,
      participants: [M1, M2, M3],
      split: {
        mode: "exact",
        parts: [
          { participantId: M1.id, value: 300n, note: "Coconut coffee" },
          { participantId: M2.id, value: 320n, note: "Latte" },
          { participantId: M3.id, value: 250n, note: null },
        ],
      },
    };
    expect(expenseSummaryText(expense, LINK)).toBe(
      [
        "COFFEE · Tue 15 Dec",
        "Paid by M1 · Total USD 8.70",
        RULE,
        "M1 · Coconut coffee · USD 3.00",
        "M2 · Latte · USD 3.20",
        "မြမြ · USD 2.50",
        RULE,
        "PAY M1",
        "M2 USD 3.20 · မြမြ USD 2.50",
        FOOTER,
      ].join("\n"),
    );
  });

  it("equal split: says so, and the remainder follows splitEqually", () => {
    // splitEqually: 100,000 / 3 = 33,333 each, the 1 left over to the lowest id (M1).
    const expense: Expense = {
      id: "e2",
      description: "Hotel, 2 nights",
      date: "2026-12-12",
      amount: mmk(100_000n),
      payer: M2,
      participants: [M1, M2, M3],
      split: { mode: "equal", participantIds: [M1.id, M2.id, M3.id] },
    };
    expect(expenseSummaryText(expense, LINK)).toBe(
      [
        "HOTEL, 2 NIGHTS · Sat 12 Dec",
        "Paid by M2 · Total MMK 100,000",
        "Split equally between 3",
        RULE,
        "M1 · MMK 33,334",
        "M2 · MMK 33,333",
        "မြမြ · MMK 33,333",
        RULE,
        "PAY M2",
        "M1 MMK 33,334 · မြမြ MMK 33,333",
        FOOTER,
      ].join("\n"),
    );
  });

  it("shares split: says so, amounts from splitByShares", () => {
    // 3,000 by shares 2:1 -> 2,000 and 1,000.
    const expense: Expense = {
      id: "e3",
      description: null,
      date: "2026-12-14",
      amount: mmk(3_000n),
      payer: M1,
      participants: [M1, M2],
      split: {
        mode: "shares",
        parts: [
          { participantId: M1.id, value: 2n },
          { participantId: M2.id, value: 1n },
        ],
      },
    };
    expect(expenseSummaryText(expense, LINK)).toBe(
      [
        "EXPENSE · Mon 14 Dec",
        "Paid by M1 · Total MMK 3,000",
        "Split by shares",
        RULE,
        "M1 · MMK 2,000",
        "M2 · MMK 1,000",
        RULE,
        "PAY M1",
        "M2 MMK 1,000",
        FOOTER,
      ].join("\n"),
    );
  });

  it("no PAY block when the payer is the only one sharing it", () => {
    const expense: Expense = {
      id: "e4",
      description: "Taxi",
      date: "2026-12-14",
      amount: mmk(5_000n),
      payer: M1,
      participants: [M1],
      split: { mode: "equal", participantIds: [M1.id] },
    };
    expect(expenseSummaryText(expense, LINK)).toBe(
      [
        "TAXI · Mon 14 Dec",
        "Paid by M1 · Total MMK 5,000",
        "Split equally between 1",
        RULE,
        "M1 · MMK 5,000",
        FOOTER,
      ].join("\n"),
    );
  });

  it("leaves out a 0 share from the PAY block (exact amount 0)", () => {
    const expense: Expense = {
      id: "e5",
      description: "Lunch",
      date: "2026-12-14",
      amount: mmk(5_000n),
      payer: M1,
      participants: [M1, M2],
      split: {
        mode: "exact",
        parts: [
          { participantId: M1.id, value: 5_000n },
          { participantId: M2.id, value: 0n },
        ],
      },
    };
    const text = expenseSummaryText(expense, LINK);
    expect(text).toContain("M2 · MMK 0");
    expect(text).not.toContain("PAY M1");
  });
});

describe("whoPaysWhomSummaryText", () => {
  it("lists each payment and how many settle everything", () => {
    expect(
      whoPaysWhomSummaryText({
        groupName: "Office coffee",
        transfers: [
          { from: M2, to: M1, amount: usd(320n) },
          { from: M3, to: M1, amount: usd(250n) },
        ],
        link: LINK,
      }),
    ).toBe(
      [
        "OFFICE COFFEE · who pays whom",
        RULE,
        "M2 → M1  USD 3.20",
        "မြမြ → M1  USD 2.50",
        RULE,
        "2 payments settle everything.",
        FOOTER,
      ].join("\n"),
    );
  });

  it("one payment", () => {
    expect(
      whoPaysWhomSummaryText({
        groupName: "Trip",
        transfers: [{ from: M2, to: M1, amount: mmk(1_000n) }],
        link: LINK,
      }),
    ).toBe(
      [
        "TRIP · who pays whom",
        RULE,
        "M2 → M1  MMK 1,000",
        RULE,
        "1 payment settles everything.",
        FOOTER,
      ].join("\n"),
    );
  });

  it("settled up: no payment lines", () => {
    expect(
      whoPaysWhomSummaryText({
        groupName: "Trip",
        transfers: [],
        link: LINK,
      }),
    ).toBe(
      ["TRIP · who pays whom", RULE, "Everyone is settled up.", FOOTER].join(
        "\n",
      ),
    );
  });
});
