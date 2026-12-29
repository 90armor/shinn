import { describe, expect, it } from "vitest";
import { paidByPreset } from "./paidBy";

const MEMBERS = [{ id: "m-1" }, { id: "m-2" }];

describe("paidByPreset", () => {
  it("is the member who answered Who are you?", () => {
    expect(paidByPreset("m-2", MEMBERS)).toBe("m-2");
  });

  it.each([
    ["not known yet (server render, hydration)", "loading" as const],
    ["not answered", undefined],
    ["hidden", null],
    ["a member removed since", "m-9"],
  ])("is nobody when the answer is %s", (_, me) => {
    expect(paidByPreset(me, MEMBERS)).toBe("");
  });
});
