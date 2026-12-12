import { describe, expect, it } from "vitest";
import type { CurrencyCode } from "./currency";
import { AMOUNT_MAX_MINOR_UNITS } from "./limits";
import { sumMoney, type Money } from "./money";
import {
  splitByShares,
  splitEqually,
  splitExact,
  splitExpense,
  type ExpenseSplit,
  type ParticipantShare,
  type SplitPart,
} from "./split";

const mmk = (amount: bigint): Money => ({ amount, currency: "MMK" });

/** [participantId, minor units] pairs, in the returned order. */
const pairs = (shares: ParticipantShare[]) =>
  shares.map((s) => [s.participantId, s.share.amount]);

/** Parts from [participantId, value] pairs. */
const partsOf = (
  entries: readonly (readonly [string, bigint])[],
): SplitPart[] =>
  entries.map(([participantId, value]) => ({ participantId, value }));

/** "p000", "p001", … — zero-padded, so this list is already in ascending order. */
const idsOf = (n: number) =>
  Array.from({ length: n }, (_, i) => `p${String(i).padStart(3, "0")}`);

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  );
}

/** Rule invariants for one split; `sortedIds` must already be ascending. */
function expectValidSplit(total: Money, sortedIds: readonly string[]): void {
  const shares = splitEqually(total, sortedIds);
  expect(shares).toHaveLength(sortedIds.length);
  expect(shares.map((s) => s.participantId)).toEqual(sortedIds);
  expect(
    sumMoney(
      shares.map((s) => s.share),
      total.currency,
    ),
  ).toEqual(total);

  const amounts = shares.map((s) => s.share.amount);
  const max = amounts.reduce((a, b) => (a > b ? a : b));
  const min = amounts.reduce((a, b) => (a < b ? a : b));
  expect(max - min <= 1n).toBe(true);

  const n = BigInt(sortedIds.length);
  const q = total.amount / n;
  const r = total.amount % n;
  // Exactly the first r ids get q + 1, the rest get q.
  expect(amounts).toEqual(amounts.map((_, i) => (BigInt(i) < r ? q + 1n : q)));
}

describe("splitEqually: the decided example", () => {
  it("10001 split 3 ways gives 3334, 3334, 3333 in ascending id order", () => {
    expect(splitEqually(mmk(10001n), ["c", "a", "b"])).toEqual([
      { participantId: "a", share: mmk(3334n) },
      { participantId: "b", share: mmk(3334n) },
      { participantId: "c", share: mmk(3333n) },
    ]);
  });
});

describe("splitEqually: invariants", () => {
  it("sums to the total, spread <= 1, remainder to the lowest ids (totals 0..500 x 1..12 people)", () => {
    let checked = 0;
    for (let total = 0n; total <= 500n; total++) {
      for (let n = 1; n <= 12; n++) {
        expectValidSplit(mmk(total), idsOf(n));
        checked++;
      }
    }
    // Guards against the loop silently running zero times.
    expect(checked).toBe(501 * 12);
  });

  it.each([1_000_003n, 2n ** 53n + 1n, AMOUNT_MAX_MINOR_UNITS])(
    "holds for large total %s",
    (total) => {
      for (const n of [2, 3, 7, 13, 100]) {
        expectValidSplit(mmk(total), idsOf(n));
      }
    },
  );
});

describe("splitEqually: input order never matters", () => {
  const ids = ["e", "c", "a", "d", "b"];

  it.each([
    [
      7n,
      [
        ["a", 2n],
        ["b", 2n],
        ["c", 1n],
        ["d", 1n],
        ["e", 1n],
      ],
    ],
    [
      10001n,
      [
        ["a", 2001n],
        ["b", 2000n],
        ["c", 2000n],
        ["d", 2000n],
        ["e", 2000n],
      ],
    ],
  ])(
    "every permutation of 5 ids splitting %s gives the same result",
    (total, expected) => {
      const orders = permutations(ids);
      expect(orders).toHaveLength(120);
      for (const order of orders) {
        expect(pairs(splitEqually(mmk(total), order))).toEqual(expected);
      }
    },
  );
});

describe("splitEqually: ids are compared as strings (code units)", () => {
  it("not by locale: 'B' sorts before 'a'", () => {
    expect(pairs(splitEqually(mmk(1n), ["a", "B"]))).toEqual([
      ["B", 1n],
      ["a", 0n],
    ]);
  });

  it("not numerically: '10' sorts before '9'", () => {
    expect(pairs(splitEqually(mmk(1n), ["9", "10"]))).toEqual([
      ["10", 1n],
      ["9", 0n],
    ]);
  });

  it("UUID v4 ids: the extra units go to the lowest ids", () => {
    const high = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
    const mid = "9c858901-8a57-4791-81fe-4c455b099bc9";
    const low = "3b241101-e2bb-4255-8caf-4136c566a962";
    expect(pairs(splitEqually(mmk(2n), [high, mid, low]))).toEqual([
      [low, 1n],
      [mid, 1n],
      [high, 0n],
    ]);
  });
});

describe("splitEqually: edge cases", () => {
  it.each([10001n, 0n, AMOUNT_MAX_MINOR_UNITS])(
    "one participant gets the whole total %s",
    (total) => {
      expect(splitEqually(mmk(total), ["only"])).toEqual([
        { participantId: "only", share: mmk(total) },
      ]);
    },
  );

  it("total smaller than the number of participants", () => {
    expect(pairs(splitEqually(mmk(2n), ["e", "d", "c", "b", "a"]))).toEqual([
      ["a", 1n],
      ["b", 1n],
      ["c", 0n],
      ["d", 0n],
      ["e", 0n],
    ]);
  });

  it("total not divisible by the number of participants", () => {
    expect(pairs(splitEqually(mmk(100n), ["z", "x", "y"]))).toEqual([
      ["x", 34n],
      ["y", 33n],
      ["z", 33n],
    ]);
    expect(pairs(splitEqually(mmk(10n), ["d", "c", "b", "a"]))).toEqual([
      ["a", 3n],
      ["b", 3n],
      ["c", 2n],
      ["d", 2n],
    ]);
  });

  it("zero total gives everyone zero", () => {
    expect(pairs(splitEqually(mmk(0n), ["b", "a", "c"]))).toEqual([
      ["a", 0n],
      ["b", 0n],
      ["c", 0n],
    ]);
  });
});

describe("splitEqually: currencies", () => {
  it.each<CurrencyCode>(["MMK", "USD", "KHR"])(
    "every share keeps the total's currency (%s)",
    (currency) => {
      const total: Money = { amount: 10001n, currency };
      const shares = splitEqually(total, ["c", "a", "b"]);
      expect(shares).toEqual([
        { participantId: "a", share: { amount: 3334n, currency } },
        { participantId: "b", share: { amount: 3334n, currency } },
        { participantId: "c", share: { amount: 3333n, currency } },
      ]);
      // sumMoney throws on a currency mismatch, so this also checks currencies.
      expect(
        sumMoney(
          shares.map((s) => s.share),
          currency,
        ),
      ).toEqual(total);
    },
  );
});

describe("splitEqually: near AMOUNT_MAX_MINOR_UNITS", () => {
  it("the cap is the value these expectations were computed for", () => {
    expect(AMOUNT_MAX_MINOR_UNITS).toBe(999_999_999_999n);
  });

  it("the cap split 100 ways: 99 x 10,000,000,000 and 1 x 9,999,999,999", () => {
    const ids = idsOf(100);
    expect(pairs(splitEqually(mmk(AMOUNT_MAX_MINOR_UNITS), ids))).toEqual(
      ids.map((id, i) => [id, i < 99 ? 10_000_000_000n : 9_999_999_999n]),
    );
  });

  it("the cap and the cap - 1 split 3 ways", () => {
    expect(
      pairs(splitEqually(mmk(AMOUNT_MAX_MINOR_UNITS), ["c", "b", "a"])),
    ).toEqual([
      ["a", 333_333_333_333n],
      ["b", 333_333_333_333n],
      ["c", 333_333_333_333n],
    ]);
    expect(
      pairs(splitEqually(mmk(AMOUNT_MAX_MINOR_UNITS - 1n), ["c", "b", "a"])),
    ).toEqual([
      ["a", 333_333_333_333n],
      ["b", 333_333_333_333n],
      ["c", 333_333_333_332n],
    ]);
  });
});

describe("splitEqually: invalid input throws", () => {
  it("empty participant list", () => {
    expect(() => splitEqually(mmk(100n), [])).toThrow(
      "Cannot split between zero participants",
    );
  });

  it("duplicate participant ids, even when not next to each other", () => {
    expect(() => splitEqually(mmk(100n), ["a", "b", "a"])).toThrow(
      "Duplicate participant id: a",
    );
  });

  it("negative total", () => {
    expect(() => splitEqually(mmk(-1n), ["a", "b"])).toThrow(
      "Cannot split a negative amount",
    );
  });
});

describe("splitEqually: does not mutate its input", () => {
  it("leaves the caller's id array untouched", () => {
    const ids = Object.freeze(["c", "a", "b"]);
    splitEqually(mmk(10n), ids);
    expect(ids).toEqual(["c", "a", "b"]);
  });
});

// ---------------------------------------------------------------------------
// splitExact: each participant owes exactly their value.

describe("splitExact", () => {
  it("each share is the participant's value, sorted by id", () => {
    expect(
      splitExact(
        mmk(1000n),
        partsOf([
          ["c", 100n],
          ["a", 600n],
          ["b", 300n],
        ]),
      ),
    ).toEqual([
      { participantId: "a", share: mmk(600n) },
      { participantId: "b", share: mmk(300n) },
      { participantId: "c", share: mmk(100n) },
    ]);
  });

  it("every permutation of the parts gives the same result", () => {
    const entries: [string, bigint][] = [
      ["d", 1n],
      ["b", 2n],
      ["a", 3n],
      ["c", 4n],
    ];
    for (const order of permutations(entries)) {
      expect(pairs(splitExact(mmk(10n), partsOf(order)))).toEqual([
        ["a", 3n],
        ["b", 2n],
        ["c", 4n],
        ["d", 1n],
      ]);
    }
  });

  it("a part with value 0 is allowed", () => {
    expect(
      pairs(
        splitExact(
          mmk(100n),
          partsOf([
            ["b", 100n],
            ["a", 0n],
          ]),
        ),
      ),
    ).toEqual([
      ["a", 0n],
      ["b", 100n],
    ]);
  });

  it.each<CurrencyCode>(["MMK", "USD", "KHR"])(
    "every share keeps the total's currency (%s)",
    (currency) => {
      const shares = splitExact(
        { amount: 10n, currency },
        partsOf([
          ["a", 4n],
          ["b", 6n],
        ]),
      );
      expect(shares.map((s) => s.share.currency)).toEqual([currency, currency]);
    },
  );

  it("amounts at the cap, no overflow", () => {
    const ids = idsOf(100);
    const each = AMOUNT_MAX_MINOR_UNITS;
    const total = mmk(each * 100n);
    const shares = splitExact(
      total,
      ids.map((participantId) => ({ participantId, value: each })),
    );
    expect(
      sumMoney(
        shares.map((s) => s.share),
        "MMK",
      ),
    ).toEqual(total);
    expect(
      pairs(
        splitExact(
          mmk(AMOUNT_MAX_MINOR_UNITS),
          partsOf([
            ["a", AMOUNT_MAX_MINOR_UNITS - 1n],
            ["b", 1n],
          ]),
        ),
      ),
    ).toEqual([
      ["a", AMOUNT_MAX_MINOR_UNITS - 1n],
      ["b", 1n],
    ]);
  });

  it("does not mutate its input", () => {
    const parts = Object.freeze(
      partsOf([
        ["b", 7n],
        ["a", 3n],
      ]).map((p) => Object.freeze(p)),
    );
    splitExact(mmk(10n), parts);
    expect(parts.map((p) => p.participantId)).toEqual(["b", "a"]);
  });
});

// Each invalid input breaks one rule and passes the others, so every test
// hits only the check it names.
describe("splitExact: invalid input throws", () => {
  it("values that sum to less than the total", () => {
    expect(() =>
      splitExact(
        mmk(1000n),
        partsOf([
          ["a", 600n],
          ["b", 300n],
        ]),
      ),
    ).toThrow("Exact amounts sum to 900, not the total 1000");
  });

  it("values that sum to more than the total", () => {
    expect(() =>
      splitExact(
        mmk(1000n),
        partsOf([
          ["a", 600n],
          ["b", 401n],
        ]),
      ),
    ).toThrow("Exact amounts sum to 1001, not the total 1000");
  });

  it("empty part list", () => {
    expect(() => splitExact(mmk(0n), [])).toThrow(
      "Cannot split between zero participants",
    );
  });

  it("duplicate participant ids, even when not next to each other", () => {
    expect(() =>
      splitExact(
        mmk(30n),
        partsOf([
          ["a", 10n],
          ["b", 10n],
          ["a", 10n],
        ]),
      ),
    ).toThrow("Duplicate participant id: a");
  });

  it("a negative value, even when the values sum to the total", () => {
    expect(() =>
      splitExact(
        mmk(100n),
        partsOf([
          ["a", -1n],
          ["b", 101n],
        ]),
      ),
    ).toThrow("Exact amount cannot be negative: a");
  });
});

// ---------------------------------------------------------------------------
// splitByShares: largest remainder, ties to the lowest id.

describe("splitByShares: examples", () => {
  it("1000 split 2:1:1 gives 500, 250, 250", () => {
    expect(
      pairs(
        splitByShares(
          mmk(1000n),
          partsOf([
            ["a", 2n],
            ["b", 1n],
            ["c", 1n],
          ]),
        ),
      ),
    ).toEqual([
      ["a", 500n],
      ["b", 250n],
      ["c", 250n],
    ]);
  });

  it("100 split 1:1:1 gives 34, 33, 33, the extra unit on the lowest id", () => {
    expect(
      pairs(
        splitByShares(
          mmk(100n),
          partsOf([
            ["z", 1n],
            ["x", 1n],
            ["y", 1n],
          ]),
        ),
      ),
    ).toEqual([
      ["x", 34n],
      ["y", 33n],
      ["z", 33n],
    ]);
  });

  it("the leftover goes to the largest remainder, not the lowest id: 10 split a:1, b:2 gives a 3, b 7", () => {
    // a: 10/3 = 3 rem 1, b: 20/3 = 6 rem 2. By lowest id it would be 4 / 6.
    expect(
      pairs(
        splitByShares(
          mmk(10n),
          partsOf([
            ["a", 1n],
            ["b", 2n],
          ]),
        ),
      ),
    ).toEqual([
      ["a", 3n],
      ["b", 7n],
    ]);
  });

  it("a tie on the remainder goes to the lowest id among the tied", () => {
    // 1 split a:2, b:3, c:3 (S = 8): remainders 2, 3, 3 and one unit left.
    // b and c tie; b is lower. a is the lowest id but has a smaller remainder.
    expect(
      pairs(
        splitByShares(
          mmk(1n),
          partsOf([
            ["c", 3n],
            ["b", 3n],
            ["a", 2n],
          ]),
        ),
      ),
    ).toEqual([
      ["a", 0n],
      ["b", 1n],
      ["c", 0n],
    ]);
  });

  it("zero total gives everyone zero", () => {
    expect(
      pairs(
        splitByShares(
          mmk(0n),
          partsOf([
            ["b", 5n],
            ["a", 1n],
          ]),
        ),
      ),
    ).toEqual([
      ["a", 0n],
      ["b", 0n],
    ]);
  });

  it("one participant gets the whole total", () => {
    expect(
      pairs(splitByShares(mmk(AMOUNT_MAX_MINOR_UNITS), partsOf([["a", 7n]]))),
    ).toEqual([["a", AMOUNT_MAX_MINOR_UNITS]]);
  });

  it.each<CurrencyCode>(["MMK", "USD", "KHR"])(
    "every share keeps the total's currency (%s)",
    (currency) => {
      const total: Money = { amount: 1001n, currency };
      const shares = splitByShares(
        total,
        partsOf([
          ["a", 2n],
          ["b", 1n],
        ]),
      );
      // sumMoney throws on a currency mismatch, so this also checks currencies.
      expect(
        sumMoney(
          shares.map((s) => s.share),
          currency,
        ),
      ).toEqual(total);
    },
  );

  it("every permutation of the parts gives the same result", () => {
    const entries: [string, bigint][] = [
      ["e", 1n],
      ["c", 3n],
      ["a", 2n],
      ["d", 3n],
      ["b", 1n],
    ];
    const expected = pairs(splitByShares(mmk(1001n), partsOf(entries)));
    const orders = permutations(entries);
    expect(orders).toHaveLength(120);
    for (const order of orders) {
      expect(pairs(splitByShares(mmk(1001n), partsOf(order)))).toEqual(
        expected,
      );
    }
  });

  it("does not mutate its input", () => {
    const parts = Object.freeze(
      partsOf([
        ["b", 1n],
        ["a", 2n],
      ]).map((p) => Object.freeze(p)),
    );
    splitByShares(mmk(10n), parts);
    expect(parts.map((p) => p.participantId)).toEqual(["b", "a"]);
  });
});

/** Every list of `length` values taken from `values` (with repeats). */
function vectors(values: readonly bigint[], length: number): bigint[][] {
  if (length === 0) return [[]];
  return vectors(values, length - 1).flatMap((rest) =>
    values.map((value) => [...rest, value]),
  );
}

/** Rule invariants for one shares split. */
function expectValidSharesSplit(total: Money, shares: readonly bigint[]): void {
  // Ids in descending order, so the input order is never the result order.
  const ids = idsOf(shares.length).reverse();
  const parts = ids.map((participantId, i) => ({
    participantId,
    value: shares[i],
  }));
  const result = splitByShares(total, parts);
  expect(result.map((r) => r.participantId)).toEqual([...ids].reverse());
  expect(
    sumMoney(
      result.map((r) => r.share),
      total.currency,
    ),
  ).toEqual(total);

  const sum = shares.reduce((a, b) => a + b, 0n);
  const valueOf = new Map(parts.map((p) => [p.participantId, p.value]));
  const extra: bigint[] = [];
  const base: bigint[] = [];
  for (const { participantId, share } of result) {
    const exact = total.amount * valueOf.get(participantId)!;
    const floor = exact / sum;
    // Within 1 of the exact value: the floor, or the floor + 1.
    expect(share.amount === floor || share.amount === floor + 1n).toBe(true);
    (share.amount === floor ? base : extra).push(exact % sum);
  }
  // Largest remainder: everyone who got the extra unit has a remainder at
  // least as large as everyone who did not.
  if (extra.length > 0 && base.length > 0) {
    const minExtra = extra.reduce((a, b) => (a < b ? a : b));
    const maxBase = base.reduce((a, b) => (a > b ? a : b));
    expect(minExtra >= maxBase).toBe(true);
  }
}

describe("splitByShares: invariants", () => {
  it("sums to the total, each share within 1 of exact, extra units by largest remainder (totals 0..60 x every 1-4 person mix of 1, 2, 3, 7, 100)", () => {
    let checked = 0;
    for (let length = 1; length <= 4; length++) {
      for (const shares of vectors([1n, 2n, 3n, 7n, 100n], length)) {
        for (let total = 0n; total <= 60n; total++) {
          expectValidSharesSplit(mmk(total), shares);
          checked++;
        }
      }
    }
    // Guards against the loop silently running zero times.
    expect(checked).toBe((5 + 25 + 125 + 625) * 61);
  });

  it.each([1_000_003n, 2n ** 53n + 1n, AMOUNT_MAX_MINOR_UNITS])(
    "holds for large total %s",
    (total) => {
      for (const shares of [
        [1n, 2n],
        [100n, 1n, 1n],
        [3n, 7n, 11n, 13n],
        [1n],
      ]) {
        expectValidSharesSplit(mmk(total), shares);
      }
      expectValidSharesSplit(
        mmk(total),
        idsOf(100).map((_, i) => BigInt((i % 100) + 1)),
      );
    },
  );

  it("equal shares give the same result as splitEqually (totals 0..300 x 1..12 people x shares 1, 2, 7, 100)", () => {
    let checked = 0;
    for (let n = 1; n <= 12; n++) {
      const ids = idsOf(n).reverse();
      for (const share of [1n, 2n, 7n, 100n]) {
        const parts = ids.map((participantId) => ({
          participantId,
          value: share,
        }));
        for (let total = 0n; total <= 300n; total++) {
          expect(splitByShares(mmk(total), parts)).toEqual(
            splitEqually(mmk(total), ids),
          );
          checked++;
        }
      }
    }
    expect(checked).toBe(12 * 4 * 301);
  });
});

describe("splitByShares: invalid input throws", () => {
  it("empty part list", () => {
    expect(() => splitByShares(mmk(100n), [])).toThrow(
      "Cannot split between zero participants",
    );
  });

  it("duplicate participant ids, even when not next to each other", () => {
    expect(() =>
      splitByShares(
        mmk(100n),
        partsOf([
          ["a", 1n],
          ["b", 1n],
          ["a", 1n],
        ]),
      ),
    ).toThrow("Duplicate participant id: a");
  });

  it("a share of 0 next to a valid one", () => {
    // Not all zero: then S = 0 and the division would throw a RangeError anyway.
    expect(() =>
      splitByShares(
        mmk(100n),
        partsOf([
          ["a", 0n],
          ["b", 1n],
        ]),
      ),
    ).toThrow("Share must be at least 1: a");
  });

  it("a negative share", () => {
    expect(() =>
      splitByShares(
        mmk(100n),
        partsOf([
          ["a", 2n],
          ["b", -1n],
        ]),
      ),
    ).toThrow("Share must be at least 1: b");
  });

  it("negative total", () => {
    expect(() =>
      splitByShares(
        mmk(-1n),
        partsOf([
          ["a", 1n],
          ["b", 1n],
        ]),
      ),
    ).toThrow("Cannot split a negative amount");
  });
});

// ---------------------------------------------------------------------------

describe("splitExpense: dispatches on the mode", () => {
  // 10 between a and b: 5/5 equally, 3/7 exactly, 2/8 by shares 1:4.
  it("equal", () => {
    expect(
      pairs(
        splitExpense(mmk(10n), { mode: "equal", participantIds: ["b", "a"] }),
      ),
    ).toEqual([
      ["a", 5n],
      ["b", 5n],
    ]);
  });

  it("exact", () => {
    expect(
      pairs(
        splitExpense(mmk(10n), {
          mode: "exact",
          parts: partsOf([
            ["b", 7n],
            ["a", 3n],
          ]),
        }),
      ),
    ).toEqual([
      ["a", 3n],
      ["b", 7n],
    ]);
  });

  it("shares", () => {
    expect(
      pairs(
        splitExpense(mmk(10n), {
          mode: "shares",
          parts: partsOf([
            ["b", 4n],
            ["a", 1n],
          ]),
        }),
      ),
    ).toEqual([
      ["a", 2n],
      ["b", 8n],
    ]);
  });

  it("passes each mode's checks through", () => {
    expect(() =>
      splitExpense(mmk(10n), { mode: "exact", parts: partsOf([["a", 9n]]) }),
    ).toThrow("Exact amounts sum to 9, not the total 10");
    expect(() =>
      splitExpense(mmk(10n), { mode: "shares", parts: partsOf([["a", 0n]]) }),
    ).toThrow("Share must be at least 1: a");
  });

  it("an unknown mode throws instead of splitting nothing", () => {
    // Only reachable past the types (e.g. a stored mode the app can't read).
    const unknown = {
      mode: "percent",
      parts: partsOf([["a", 10n]]),
    } as unknown as ExpenseSplit;
    expect(() => splitExpense(mmk(10n), unknown)).toThrow(
      "Unknown split mode: percent",
    );
  });
});
