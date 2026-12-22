import { describe, expect, it } from "vitest";
import { readExactRow, readShareRow } from "./splitRows";

describe("readExactRow", () => {
  it("reads an amount in minor units, by the Amount field's rules", () => {
    expect(readExactRow("1,234", "MMK")).toEqual({ ok: true, value: 1234n });
    expect(readExactRow("12.5", "USD")).toEqual({ ok: true, value: 1250n });
    expect(readExactRow("0", "MMK")).toEqual({ ok: true, value: 0n });
    expect(readExactRow("1.5", "MMK")).toEqual({
      ok: false,
      message: "Enter a whole number, no decimals",
    });
  });
});

describe("readShareRow", () => {
  it.each<[string, bigint]>([
    ["1", 1n],
    ["100", 100n],
    ["007", 7n],
    ["၂", 2n],
    ["0", 0n],
  ])("reads %j", (text, value) => {
    expect(readShareRow(text)).toEqual({ ok: true, value });
  });

  it.each([
    ["101", "A share must be from 1 to 100"],
    ["-1", "Enter a whole number from 1 to 100"],
    ["1.5", "Enter a whole number from 1 to 100"],
    ["1000", "Enter a whole number from 1 to 100"],
  ])("refuses %j", (text, message) => {
    expect(readShareRow(text)).toEqual({ ok: false, message });
  });
});
