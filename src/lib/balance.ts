import {
  addMoney,
  assertSameCurrency,
  isZero,
  subtractMoney,
  sumMoney,
  type Money,
} from "./money";
import { byCodeUnit, splitExpense, type ExpenseSplit } from "./split";

/**
 * One expense as plain data; the group's currency is in `amount`, who shares
 * it and how in `split`.
 */
export type BalanceExpense = Readonly<{
  payerId: string;
  amount: Money;
  split: ExpenseSplit;
}>;

/** A member's net: positive = is owed money, negative = owes money. */
export type NetBalance = Readonly<{ memberId: string; net: Money }>;

/** `fromId` pays `amount` to `toId`. */
export type Transfer = Readonly<{
  fromId: string;
  toId: string;
  amount: Money;
}>;

/**
 * Net per member: the payer is credited the full amount and every participant
 * is debited their share from `splitExpense` (equal, exact amounts or
 * shares). A recorded settlement (a payment made, same shape as a `Transfer`)
 * credits `fromId` (who paid) and debits `toId` (who received) by its amount.
 * Every expense and settlement adds as much as it takes, so the nets always
 * sum to 0.
 *
 * Returns one entry per id that appears in an expense (payer or participant)
 * or a settlement, including nets of 0, sorted by id (code-unit order).
 * Members with neither are not known here; the caller shows them as 0.
 *
 * Throws on mixed currencies (across all expenses and settlements); an empty
 * or duplicate participant list, a negative expense amount, a negative exact
 * amount, exact amounts that do not sum to the expense amount, a share below 1
 * or an unknown split mode throw from `splitExpense`; a negative settlement
 * amount or a settlement from a member to the same member throws here. Callers
 * pass validated data, so these are programmer bugs, not user input. A zero
 * amount is allowed and moves nothing.
 */
export function computeNetBalances(
  expenses: readonly BalanceExpense[],
  settlements: readonly Transfer[] = [],
): NetBalance[] {
  const nets = new Map<string, Money>();
  const netOf = (id: string, currency: Money["currency"]): Money =>
    nets.get(id) ?? { amount: 0n, currency };
  // Only read inside the loops below, so at least one of the two exists.
  const reference = (expenses[0]?.amount ?? settlements[0]?.amount)!;

  for (const { payerId, amount, split } of expenses) {
    assertSameCurrency(reference, amount);
    const shares = splitExpense(amount, split);
    nets.set(payerId, addMoney(netOf(payerId, amount.currency), amount));
    for (const { participantId, share } of shares) {
      nets.set(
        participantId,
        subtractMoney(netOf(participantId, amount.currency), share),
      );
    }
  }

  for (const { fromId, toId, amount } of settlements) {
    assertSameCurrency(reference, amount);
    if (amount.amount < 0n) {
      throw new Error("Settlement amount cannot be negative");
    }
    if (fromId === toId) {
      throw new Error(`Settlement from and to the same member: ${fromId}`);
    }
    addPayment(nets, { fromId, toId, amount });
  }

  return [...nets.keys()]
    .sort(byCodeUnit)
    .map((memberId) => ({ memberId, net: nets.get(memberId)! }));
}

/** Paying a debt raises the payer's net and lowers the receiver's. */
function addPayment(
  nets: Map<string, Money>,
  { fromId, toId, amount }: Transfer,
): void {
  const zero: Money = { amount: 0n, currency: amount.currency };
  nets.set(fromId, addMoney(nets.get(fromId) ?? zero, amount));
  nets.set(toId, subtractMoney(nets.get(toId) ?? zero, amount));
}

/**
 * "Who pays whom" from the nets, with a deterministic greedy: repeatedly the
 * debtor who owes the most pays the creditor who is owed the most the smaller
 * of the two amounts. After every transfer both sides are re-evaluated (the
 * leftover goes back into the comparison). Ties go to the lowest member id
 * (code-unit order). Members with net 0 appear in no transfer. Every step
 * zeroes at least one member and the last zeroes two, so there are at most
 * (members with a non-zero net) - 1 transfers. Output is in greedy order;
 * the input order never matters.
 *
 * Throws on mixed currencies, a duplicate member id, or nets that do not sum
 * to 0 (the greedy relies on it).
 */
export function computeTransfers(balances: readonly NetBalance[]): Transfer[] {
  if (balances.length === 0) return [];
  const { currency } = balances[0].net;
  for (const { net } of balances) assertSameCurrency(balances[0].net, net);
  const total = sumMoney(
    balances.map((b) => b.net),
    currency,
  );
  if (!isZero(total)) throw new Error("Net balances must sum to zero");

  const remaining = new Map<string, Money>();
  const ids = balances.map((b) => b.memberId).sort(byCodeUnit);
  for (let i = 1; i < ids.length; i++) {
    if (ids[i] === ids[i - 1]) {
      throw new Error(`Duplicate member id: ${ids[i]}`);
    }
  }
  for (const { memberId, net } of balances) remaining.set(memberId, net);

  const transfers: Transfer[] = [];
  for (;;) {
    // Scan in ascending id order with strict comparisons: ties keep the lowest id.
    let debtorId: string | undefined;
    let creditorId: string | undefined;
    for (const id of ids) {
      const net = remaining.get(id)!.amount;
      if (
        net < 0n &&
        (debtorId === undefined || net < remaining.get(debtorId)!.amount)
      ) {
        debtorId = id;
      }
      if (
        net > 0n &&
        (creditorId === undefined || net > remaining.get(creditorId)!.amount)
      ) {
        creditorId = id;
      }
    }
    // Nets sum to 0, so no debtor means no creditor either.
    if (debtorId === undefined || creditorId === undefined) return transfers;

    const debt = -remaining.get(debtorId)!.amount;
    const credit = remaining.get(creditorId)!.amount;
    const amount: Money = { amount: debt < credit ? debt : credit, currency };
    transfers.push({ fromId: debtorId, toId: creditorId, amount });
    remaining.set(debtorId, addMoney(remaining.get(debtorId)!, amount));
    remaining.set(
      creditorId,
      subtractMoney(remaining.get(creditorId)!, amount),
    );
  }
}

/**
 * "Who pays whom" after `payments` (oldest first): paying a shown line, in
 * part or in full, changes only that line, so what a payment leaves to pay is
 * what the next page shows. Working everything out again after each payment
 * could pair the members differently.
 *
 * So the lines are `computeTransfers` of the expenses with each payment taken
 * off the line of its two members. An old payment may no longer fit (a later
 * expense changed the lines): the oldest payments are then counted in the
 * nets first, as few as make the rest fit. With all of them counted it is
 * `computeTransfers` of the current nets.
 *
 * The lines always settle the current nets, in `computeTransfers`' order. Now
 * and then there is one more than working everything out again would give.
 * Throws where `computeNetBalances` does.
 */
export function transfersAfterPayments(
  expenses: readonly BalanceExpense[],
  payments: readonly Transfer[],
): Transfer[] {
  // Validates every payment, also those only taken off a line.
  computeNetBalances(expenses, payments);

  const nets = new Map(
    computeNetBalances(expenses).map(({ memberId, net }) => [memberId, net]),
  );
  for (let counted = 0; ; counted++) {
    const lines = takeOff(
      computeTransfers([...nets].map(([memberId, net]) => ({ memberId, net }))),
      payments.slice(counted),
    );
    // Nothing is left to take off once all are counted, so this ends.
    if (lines) return lines;
    addPayment(nets, payments[counted]);
  }
}

/** `lines` less the payments, or null when one has no line or is more than it. */
function takeOff(
  lines: readonly Transfer[],
  payments: readonly Transfer[],
): Transfer[] | null {
  const left = [...lines];
  for (const { fromId, toId, amount } of payments) {
    const index = left.findIndex(
      (line) => line.fromId === fromId && line.toId === toId,
    );
    if (index === -1 || left[index].amount.amount < amount.amount) return null;
    left[index] = {
      ...left[index],
      amount: subtractMoney(left[index].amount, amount),
    };
  }
  return left.filter((line) => !isZero(line.amount));
}
