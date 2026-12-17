/** The fields expenseCounts reads; an Expense from the expense service fits. */
type CountedExpense = {
  payer: { id: string };
  participants: readonly { id: string }[];
};

/**
 * How many expenses each member is in, by member id: as the payer, as one of
 * the people sharing it, or both (counted once). For the Members tab's
 * "In 2 of 6 expenses". A member in none is missing from the map.
 */
export function expenseCounts(
  expenses: readonly CountedExpense[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const expense of expenses) {
    const ids = new Set([
      expense.payer.id,
      ...expense.participants.map((p) => p.id),
    ]);
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}
