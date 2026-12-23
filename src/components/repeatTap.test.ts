import { describe, expect, it } from "vitest";
import { nextTap, NO_TAPS } from "./repeatTap";

const tap = { time: 5000, x: 300, y: 400 };
const after = nextTap(NO_TAPS, 1, tap);

describe("nextTap", () => {
  it.each([
    ["the same place at once", { time: 5000, x: 300, y: 400 }, true],
    ["a fingertip away, just under 1 s", { time: 5999, x: 324, y: 432 }, true],
    ["1 s later", { time: 6000, x: 300, y: 400 }, false],
    ["more than 40px away", { time: 5100, x: 325, y: 433 }, false],
  ])("%s: %o -> %s", (_, press, expected) => {
    expect(nextTap(after, 1, press).repeat).toBe(expected);
  });

  it("is never the first press", () => {
    expect(after.repeat).toBe(false);
  });

  it("never the keyboard, right after a tap or a double tap at its place", () => {
    const twice = nextTap(after, 2, { ...tap, time: 5100 });
    expect(twice.repeat).toBe(true);
    expect(nextTap(twice, 0, { ...tap, time: 5200 }).repeat).toBe(false);
  });

  it("counts from the newest tap: a third quick one is refused too, one a second later is not", () => {
    const twice = nextTap(after, 2, { ...tap, time: 5600 });
    const third = nextTap(twice, 3, { ...tap, time: 6100 });
    expect(third.repeat).toBe(true);
    expect(nextTap(third, 1, { ...tap, time: 7100 }).repeat).toBe(false);
  });
});
