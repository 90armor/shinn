import { describe, expect, it } from "vitest";
import { shownNames, youLine } from "./youLine";

const mmk = (amount: bigint) => ({ amount, currency: "MMK" as const });
const ME = { id: "me", name: "Su" };
const person = (name: string) => ({ id: name, name });
const pays = (name: string) => ({
  from: ME,
  to: person(name),
  amount: mmk(1000n),
});
const paidBy = (name: string) => ({
  from: person(name),
  to: ME,
  amount: mmk(1000n),
});
const OTHERS = {
  from: person("May"),
  to: person("Aung"),
  amount: mmk(5000n),
};

describe("youLine", () => {
  it("you owe: a positive amount, and whom to pay", () => {
    expect(youLine("me", mmk(-1000n), [OTHERS, pays("Aung")])).toEqual({
      words: "You owe",
      amount: mmk(1000n),
      className: "text-owe",
      tone: "owe",
      detail: "Pay Aung",
    });
  });

  it("you get back: from whom", () => {
    expect(youLine("me", mmk(1000n), [paidBy("Bo Bo"), OTHERS])).toEqual({
      words: "You get back",
      amount: mmk(1000n),
      className: "text-owed",
      tone: "owed",
      detail: "From Bo Bo",
    });
  });

  it("names two people, and counts three or more", () => {
    const detail = (names: string[]) =>
      youLine("me", mmk(-9000n), names.map(pays)).detail;
    expect(detail(["Aung", "May"])).toBe("Pay Aung and May");
    expect(detail(["Aung", "May", "Bo Bo"])).toBe("Pay 3 people");
    expect(
      youLine("me", mmk(9000n), ["Aung", "May", "Bo Bo"].map(paidBy)).detail,
    ).toBe("From 3 people");
  });

  it("settled up: no amount, whatever the others owe", () => {
    expect(youLine("me", mmk(0n), [OTHERS])).toEqual({
      words: "You're settled up",
      amount: null,
      className: "",
      tone: "neutral",
      detail: "Nothing to pay",
    });
  });
});

describe("shownNames", () => {
  it("shows up to 8 names whole, and 6 of 9 or more until opened", () => {
    expect(shownNames(8, false)).toBe(8);
    expect(shownNames(9, false)).toBe(6);
    expect(shownNames(12, false)).toBe(6);
    expect(shownNames(12, true)).toBe(12);
  });
});
