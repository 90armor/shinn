import type { Expense } from "./service";

/**
 * The expenses Repeat… lists: one per description, its newest copy. Takes
 * the Expenses list's order (newest date, then last added), so the first
 * copy of each description wins and the result keeps that order.
 * Descriptions match after trimming, ignoring upper/lower case ("Coffee" =
 * "coffee "); expenses with no description count as one more description.
 */
export function repeatChoices(expenses: readonly Expense[]): Expense[] {
  const seen = new Set<string>();
  const choices: Expense[] = [];
  for (const expense of expenses) {
    const key = (expense.description ?? "").trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    choices.push(expense);
  }
  return choices;
}
