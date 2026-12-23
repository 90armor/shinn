import { describe, expect, it } from "vitest";
import { isRepeatTap } from "./repeatTap";

const last = { time: 5000, x: 300, y: 400 };

describe("isRepeatTap", () => {
  it.each([
    ["the same place at once", { time: 5000, x: 300, y: 400 }, true],
    ["a fingertip away, just under 1 s", { time: 5999, x: 324, y: 432 }, true],
    ["1 s later", { time: 6000, x: 300, y: 400 }, false],
    ["more than 40px away", { time: 5100, x: 325, y: 433 }, false],
  ])("%s: %o -> %s", (_, press, expected) => {
    expect(isRepeatTap(last, press)).toBe(expected);
  });

  it("is never the first press", () => {
    expect(isRepeatTap(null, last)).toBe(false);
  });
});
