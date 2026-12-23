import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/money";
import { EXAMPLE_GROUP } from "./exampleGroup";

describe("EXAMPLE_GROUP", () => {
  it("is a trip of three with two expenses", () => {
    expect(EXAMPLE_GROUP.members).toEqual(["Aung", "Mya", "Su"]);
    expect(
      EXAMPLE_GROUP.expenses.map(
        ({ title, paidBy, amount }) =>
          `${title}, ${paidBy}, ${formatMoney(amount)}`,
      ),
    ).toEqual(["Hotel, Aung, 90,000 MMK", "Dinner, Su, 30,000 MMK"]);
  });

  // Each owes 30,000 + 10,000 (splitEqually). Aung: 90,000 - 40,000 = +50,000;
  // Mya: -40,000; Su: 30,000 - 40,000 = -10,000. Biggest debt first
  // (computeTransfers).
  it("settles as the app itself would", () => {
    expect(
      EXAMPLE_GROUP.transfers.map(
        ({ from, to, amount }) => `${from} pays ${to} ${formatMoney(amount)}`,
      ),
    ).toEqual(["Mya pays Aung 40,000 MMK", "Su pays Aung 10,000 MMK"]);
  });
});
