import { describe, expect, it } from "vitest";
import type { Money } from "@/lib/money";
import {
  draftKey,
  leftToPay,
  lineKey,
  startLineKey,
  type PartPaymentLine,
} from "./partPayment";

const mmk = (amount: bigint): Money => ({ amount, currency: "MMK" });
const AUNG = { id: "aung", name: "Aung" };
const MYA = { id: "mya", name: "Mya" };
const SU = { id: "su", name: "Su" };

const line = (from: typeof AUNG, to: typeof AUNG): PartPaymentLine => ({
  from,
  to,
  amount: mmk(55_167n),
  lastPaymentId: "",
});

describe("startLineKey", () => {
  const myaToAung = line(MYA, AUNG);
  const suToAung = line(SU, AUNG);

  it("one line: that one, whoever this device's user is", () => {
    for (const me of ["loading", undefined, null, "aung", "su"] as const) {
      expect(startLineKey(me, [myaToAung])).toBe(lineKey(myaToAung));
    }
  });

  it("several lines: the one this device's user pays", () => {
    expect(startLineKey("su", [myaToAung, suToAung])).toBe(lineKey(suToAung));
  });

  it("asks when they pay two lines, none, or are not known", () => {
    const lines = [myaToAung, suToAung, line(MYA, SU)];
    for (const me of ["mya", "aung", "loading", undefined, null] as const) {
      expect(startLineKey(me, lines)).toBe("");
    }
    expect(startLineKey("mya", [])).toBe("");
  });

  it("a line's key does not depend on its amount, but on who pays whom", () => {
    expect(lineKey({ ...myaToAung, amount: mmk(1n) })).toBe(lineKey(myaToAung));
    expect(lineKey(line(AUNG, MYA))).not.toBe(lineKey(myaToAung));
  });
});

describe("draftKey", () => {
  const lines = [line(MYA, AUNG), line(SU, AUNG)];
  const key = draftKey("", lines);

  it("is the same for the same lines, read again", () => {
    expect(draftKey("", [line(MYA, AUNG), line(SU, AUNG)])).toBe(key);
  });

  it.each([
    ["a line has gone", "", [lines[0]]],
    [
      "a line's amount changed",
      "",
      [{ ...lines[0], amount: mmk(1n) }, lines[1]],
    ],
    [
      "a payment was recorded, with the same amount left (an expense came too)",
      "",
      [{ ...lines[0], lastPaymentId: "s-1" }, lines[1]],
    ],
    ["it starts on another line", lineKey(lines[0]), lines],
  ])("differs when %s", (_, start, changed) => {
    expect(draftKey(start, changed)).not.toBe(key);
  });
});

describe("leftToPay", () => {
  it.each([
    ["30,000", "25,167 MMK"],
    ["၃၀၀၀၀", "25,167 MMK"],
    ["55,167", "0 MMK"],
  ])("%j of 55,167 MMK leaves %s", (typed, left) => {
    expect(leftToPay(mmk(55_167n), typed)).toBe(left);
  });

  it.each([[""], ["0"], ["-5"], ["55,168"], ["300,000"], ["abc"], ["1.5"]])(
    "%j says nothing yet",
    (typed) => {
      expect(leftToPay(mmk(55_167n), typed)).toBe("–");
    },
  );
});
