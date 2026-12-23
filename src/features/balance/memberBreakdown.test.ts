import { describe, expect, it } from "vitest";
import type { Expense } from "@/features/expense/service";
import type { Settlement } from "@/features/settlement/service";
import { computeNetBalances } from "@/lib/balance";
import type { ExpenseSplit } from "@/lib/split";
import { memberBreakdown } from "./memberBreakdown";

// In id order: the equal split's extra unit goes to the lowest id.
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };
const CHIT = { id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f", name: "Chit" };
const DAW_MYA = { id: "4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a", name: "Daw Mya" };
const EVERYONE = [AUNG, BO_BO, CHIT, DAW_MYA];

const usd = (amount: bigint) => ({ amount, currency: "USD" as const });

function expense(
  id: string,
  payer: typeof AUNG,
  amount: bigint,
  split: ExpenseSplit,
): Expense {
  const ids =
    split.mode === "equal"
      ? split.participantIds
      : split.parts.map((part) => part.participantId);
  return {
    id,
    description: id,
    date: "2026-12-05",
    amount: usd(amount),
    payer,
    participants: EVERYONE.filter((member) => ids.includes(member.id)),
    split,
  };
}

function payment(from: typeof AUNG, to: typeof AUNG, amount: bigint) {
  return {
    id: `${from.name}-${to.name}`,
    fromId: from.id,
    toId: to.id,
    amount: usd(amount),
    createdAt: new Date("2026-12-06T00:00:00Z"),
  } satisfies Settlement;
}

// 10.00 between 3 is 3.34 / 3.33 / 3.33, the extra cent to the lowest id.
const DINNER = expense("Dinner", AUNG, 1000n, {
  mode: "equal",
  participantIds: [AUNG.id, BO_BO.id, CHIT.id],
});
// Bo Bo pays and does not share.
const TICKETS = expense("Tickets", BO_BO, 700n, {
  mode: "exact",
  parts: [
    { participantId: AUNG.id, value: 450n, note: null },
    { participantId: CHIT.id, value: 250n, note: null },
  ],
});
// 1 : 2 of 9.00 is 3.00 / 6.00.
const TAXI = expense("Taxi", CHIT, 900n, {
  mode: "shares",
  parts: [
    { participantId: BO_BO.id, value: 1n },
    { participantId: CHIT.id, value: 2n },
  ],
});
const EXPENSES = [TAXI, TICKETS, DINNER];
const PAYMENTS = [payment(CHIT, AUNG, 100n), payment(BO_BO, CHIT, 50n)];

const of = (memberId: string) =>
  memberBreakdown({
    memberId,
    currency: "USD",
    expenses: EXPENSES,
    settlements: PAYMENTS,
  });

describe("memberBreakdown", () => {
  it("adds up what the member paid, their shares, and payments made and received", () => {
    expect(of(AUNG.id)).toMatchObject({
      paid: usd(1000n),
      share: usd(784n), // 334 + 450
      made: usd(0n),
      received: usd(100n),
    });
    expect(of(CHIT.id)).toMatchObject({
      paid: usd(900n),
      share: usd(1183n), // 333 + 250 + 600
      made: usd(100n),
      received: usd(50n),
    });
  });

  it("lists the expenses the member paid or shares, in the given order, with their own share", () => {
    expect(of(AUNG.id).expenses).toEqual([
      { expense: TICKETS, share: usd(450n) },
      { expense: DINNER, share: usd(334n) },
    ]);
  });

  it("keeps an expense the member paid and does not share, with a share of 0", () => {
    expect(of(BO_BO.id).expenses).toContainEqual({
      expense: TICKETS,
      share: usd(0n),
    });
  });

  it("is all zeros for a member in nothing", () => {
    const zero = usd(0n);
    expect(of(DAW_MYA.id)).toEqual({
      paid: zero,
      share: zero,
      made: zero,
      received: zero,
      expenses: [],
    });
  });

  it("paid − share + made − received is the net the balance shows, for every member", () => {
    const nets = computeNetBalances(
      EXPENSES.map((e) => ({
        payerId: e.payer.id,
        amount: e.amount,
        split: e.split,
      })),
      PAYMENTS,
    );
    expect(nets).toHaveLength(3);
    for (const { memberId, net } of nets) {
      const { paid, share, made, received } = of(memberId);
      expect(paid.amount - share.amount + made.amount - received.amount).toBe(
        net.amount,
      );
    }
  });
});
