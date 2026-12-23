import { computeNetBalances, computeTransfers } from "@/lib/balance";
import type { Money } from "@/lib/money";

const MEMBERS = ["Aung", "Mya", "Su"] as const;

const mmk = (amount: bigint): Money => ({ amount, currency: "MMK" });

/** Each one is split equally between all the members. */
const EXPENSES: readonly {
  title: string;
  paidBy: (typeof MEMBERS)[number];
  amount: Money;
}[] = [
  { title: "Hotel", paidBy: "Aung", amount: mmk(90_000n) },
  { title: "Dinner", paidBy: "Su", amount: mmk(30_000n) },
];

/**
 * The made-up group on Home's first visit. Who pays whom is worked out by the
 * app's own rules, so the example cannot promise something else; the names
 * stand in for member ids.
 */
export const EXAMPLE_GROUP = {
  name: "Bagan trip",
  members: MEMBERS,
  expenses: EXPENSES,
  transfers: computeTransfers(
    computeNetBalances(
      EXPENSES.map(({ paidBy, amount }) => ({
        payerId: paidBy,
        amount,
        split: { mode: "equal", participantIds: MEMBERS },
      })),
    ),
  ).map(({ fromId, toId, amount }) => ({ from: fromId, to: toId, amount })),
};
