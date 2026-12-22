import { describe, expect, it } from "vitest";
import type { CurrencyCode } from "@/lib/currency";
import { PARTICIPANTS_MAX } from "@/lib/limits";
import { formatAmount, formatMoney } from "@/lib/money";
import { splitByShares, splitEqually } from "@/lib/split";
import { splitPreview, type SplitPreviewValues } from "./splitPreview";

const IDS = ["m-2", "m-3", "m-1"];

function preview(
  values: Partial<SplitPreviewValues>,
  currency: CurrencyCode = "MMK",
) {
  return splitPreview(
    {
      amount: "135,000",
      splitMode: "equal",
      participantIds: IDS,
      splitMemberIds: IDS,
      exactAmounts: ["", "", ""],
      shareCounts: ["1", "1", "1"],
      ...values,
    },
    currency,
  );
}

const exact = (
  exactAmounts: string[],
  values: Partial<SplitPreviewValues> = {},
  currency: CurrencyCode = "MMK",
) => preview({ splitMode: "exact", exactAmounts, ...values }, currency);

const shares = (
  shareCounts: string[],
  values: Partial<SplitPreviewValues> = {},
  currency: CurrencyCode = "MMK",
) => preview({ splitMode: "shares", shareCounts, ...values }, currency);

describe("splitPreview", () => {
  describe("Equally", () => {
    it.each<[string, string[], CurrencyCode, string]>([
      ["135,000", IDS, "MMK", "45,000 MMK each"],
      ["100,000", IDS, "MMK", "33,333 or 33,334 MMK each"],
      ["10", IDS, "USD", "3.33 or 3.34 USD each"],
      ["9.00", IDS, "USD", "3.00 USD each"],
      ["1", IDS, "MMK", "0 or 1 MMK each"],
      ["500", ["m-1"], "KHR", "500 KHR each"],
      ["၄၅၀၀၀", IDS, "MMK", "15,000 MMK each"],
    ])("%s between %j in %s: %s", (amount, participantIds, currency, text) => {
      expect(preview({ amount, participantIds }, currency)).toEqual({
        mode: "equal",
        text,
      });
    });

    it("names exactly the amounts splitEqually gives", () => {
      const given = splitEqually({ amount: 100000n, currency: "MMK" }, IDS)
        .map(({ share }) => share.amount)
        .sort((a, b) => Number(a - b));
      const amount = (value: bigint) =>
        formatAmount({ amount: value, currency: "MMK" });
      expect(preview({ amount: "100,000" })).toEqual({
        mode: "equal",
        text: `${amount(given[0])} or ${amount(given[2])} MMK each`,
      });
    });

    it("shows nothing with nobody chosen", () => {
      expect(preview({ participantIds: [] })).toBeNull();
    });
  });

  // Never a guess: the server would refuse these amounts.
  it.each(["", " ", "0", "-5", "12,50", "1.5", "abc", "10,000,000,000"])(
    "shows nothing for the amount %j, in any mode",
    (amount) => {
      expect(preview({ amount })).toBeNull();
      expect(exact(["1", "", ""], { amount })).toBeNull();
      expect(shares(["1", "1", "1"], { amount })).toBeNull();
    },
  );

  it("shows nothing for more people than one expense takes, in any mode", () => {
    const people = (count: number) => {
      const ids = Array.from({ length: count }, (_, i) => `m-${i}`);
      const ones = ids.map(() => "1");
      return {
        amount: "1,000",
        participantIds: ids,
        splitMemberIds: ids,
        exactAmounts: ones,
        shareCounts: ones,
      };
    };
    for (const splitMode of ["equal", "exact", "shares"]) {
      const at = (count: number) => preview({ ...people(count), splitMode });
      expect(at(PARTICIPANTS_MAX)).not.toBeNull();
      expect(at(PARTICIPANTS_MAX + 1)).toBeNull();
    }
  });

  it("shows nothing for an unknown mode", () => {
    expect(preview({ splitMode: "" })).toBeNull();
    expect(preview({ splitMode: "percent" })).toBeNull();
  });

  describe("Exact amounts", () => {
    it.each<[string[], "left" | "over" | "done", string]>([
      [["", "", ""], "left", "135,000 MMK left"],
      [["70,000", "44,000", "20,000"], "left", "1,000 MMK left"],
      [["70,000", " ", "0"], "left", "65,000 MMK left"],
      [["70,000", "44,000", "21,000"], "done", "Adds up"],
      [["70,000", "44,000", "23,000"], "over", "2,000 MMK over"],
      [["၇၀၀၀၀", "", ""], "left", "65,000 MMK left"],
    ])("%j: %s, %s", (rows, state, text) => {
      expect(exact(rows)).toEqual({ mode: "exact", state, text });
    });

    it("counts cents", () => {
      expect(exact(["3.33", "3.33", "3.33"], { amount: "10" }, "USD")).toEqual({
        mode: "exact",
        state: "left",
        text: "0.01 USD left",
      });
    });

    it.each(["-1", "12,50", "x", "1.5"])(
      "shows nothing while a row reads %j",
      (row) => {
        expect(exact(["70,000", row, ""])).toBeNull();
      },
    );
  });

  describe("Shares", () => {
    it("gives each person their amount, by member id", () => {
      expect(shares(["2", "1", ""])).toEqual({
        mode: "shares",
        byMember: new Map([
          ["m-2", "90,000 MMK"],
          ["m-3", "45,000 MMK"],
          ["m-1", "Not sharing"],
        ]),
      });
    });

    it("puts the odd kyat where splitByShares does", () => {
      const result = shares(["1", "1", "1"], { amount: "100,000" });
      const saved = splitByShares(
        { amount: 100000n, currency: "MMK" },
        IDS.map((participantId) => ({ participantId, value: 1n })),
      );
      expect(result).toEqual({
        mode: "shares",
        byMember: new Map(
          saved.map((s) => [s.participantId, formatMoney(s.share)]),
        ),
      });
    });

    it("reads Burmese digits, and 0 as not sharing", () => {
      expect(shares(["၂", "0", "1"])).toMatchObject({
        byMember: new Map([
          ["m-2", "90,000 MMK"],
          ["m-3", "Not sharing"],
          ["m-1", "45,000 MMK"],
        ]),
      });
    });

    it.each(["101", "-1", "1.5", "x"])(
      "shows nothing while a share reads %j",
      (row) => {
        expect(shares(["1", row, "1"])).toBeNull();
      },
    );

    it("shows nothing with every share blank", () => {
      expect(shares(["", "", "0"])).toBeNull();
    });
  });
});
