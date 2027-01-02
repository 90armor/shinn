import { describe, expect, it } from "vitest";
import type { Expense } from "@/features/expense/service";
import type { Money } from "@/lib/money";
import {
  allExpensesSummaryText,
  expenseSummaryText,
  whoPaysWhomSummaryText,
} from "./summaryText";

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
  it("exact split: each person's amount next to their name, the note last, the payer marked (paid)", () => {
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
        "M1 paid 8.70 USD",
        RULE,
        "M1  3.00 · Coconut coffee (paid)",
        "M2  3.20 · Latte",
        "မြမြ  2.50",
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
        "M2 paid 100,000 MMK",
        "Split equally between 3",
        RULE,
        "M1  33,334",
        "M2  33,333 (paid)",
        "မြမြ  33,333",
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
        "M1 paid 3,000 MMK",
        "Split by shares",
        RULE,
        "M1  2,000 (paid)",
        "M2  1,000",
        FOOTER,
      ].join("\n"),
    );
  });

  it("a payer who does not share it gets no line", () => {
    const expense: Expense = {
      id: "e4",
      description: "Taxi",
      date: "2026-12-14",
      amount: mmk(5_000n),
      payer: M1,
      participants: [M2],
      split: { mode: "equal", participantIds: [M2.id] },
    };
    expect(expenseSummaryText(expense, LINK)).toBe(
      [
        "TAXI · Mon 14 Dec",
        "M1 paid 5,000 MMK",
        "Split equally between 1",
        RULE,
        "M2  5,000",
        FOOTER,
      ].join("\n"),
    );
  });
});

describe("allExpensesSummaryText", () => {
  const expense = (
    id: string,
    description: string | null,
    date: string,
    amount: Money,
    payer: Expense["payer"],
  ): Expense => ({
    id,
    description,
    date,
    amount,
    payer,
    participants: [M1, M2],
    split: { mode: "equal", participantIds: [M1.id, M2.id] },
  });

  it("one line per expense under its date, in the list's order, the total, then who pays whom", () => {
    expect(
      allExpensesSummaryText({
        groupName: "Trip",
        expenses: [
          expense("e3", "ညစာ", "2027-01-02", usd(192n), M1),
          expense("e2", null, "2026-12-31", usd(1_000n), M2),
          expense("e1", "Bus (SR to PP)", "2026-12-31", usd(3_395n), M1),
        ],
        transfers: [{ from: M2, to: M1, amount: usd(1_294n) }],
        link: LINK,
      }),
    ).toBe(
      [
        "TRIP · all expenses (USD)",
        RULE,
        "Sat 2 Jan",
        "ညစာ  1.92 · M1 paid",
        "",
        // Not the newest one's year, so it is shown.
        "Thu 31 Dec 2026",
        "Expense  10.00 · M2 paid",
        "Bus (SR to PP)  33.95 · M1 paid",
        RULE,
        // 1.92 + 10.00 + 33.95
        "Total  45.87",
        RULE,
        "M2 → M1  12.94",
        "1 payment settles everything.",
        FOOTER,
      ].join("\n"),
    );
  });

  it("settled up: the last block says so", () => {
    expect(
      allExpensesSummaryText({
        groupName: "Trip",
        expenses: [expense("e1", "Taxi", "2026-12-14", mmk(5_000n), M1)],
        transfers: [],
        link: LINK,
      }),
    ).toBe(
      [
        "TRIP · all expenses (MMK)",
        RULE,
        "Mon 14 Dec",
        "Taxi  5,000 · M1 paid",
        RULE,
        "Total  5,000",
        RULE,
        "Everyone is settled up.",
        FOOTER,
      ].join("\n"),
    );
  });
});

describe("whoPaysWhomSummaryText", () => {
  it("lists each payment, the currency once in the heading", () => {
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
        "OFFICE COFFEE · who pays whom (USD)",
        RULE,
        "M2 → M1  3.20",
        "မြမြ → M1  2.50",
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
        "TRIP · who pays whom (MMK)",
        RULE,
        "M2 → M1  1,000",
        RULE,
        "1 payment settles everything.",
        FOOTER,
      ].join("\n"),
    );
  });

  it("settled up: no payment lines and no currency", () => {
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
