import { describe, expect, it } from "vitest";
import { canScroll, canSwipe, hasScrollRoom } from "./scrollRoom";

const box = (position: number) => ({ position, content: 500, view: 300 });

describe("hasScrollRoom", () => {
  it("towards the end, until it is there", () => {
    expect(hasScrollRoom(box(0), 5)).toBe(true);
    expect(hasScrollRoom(box(198), 5)).toBe(true);
    expect(hasScrollRoom(box(199.4), 5)).toBe(false);
    expect(hasScrollRoom(box(200), 5)).toBe(false);
  });

  it("back, until the start; a bounce past it (Safari) has none", () => {
    expect(hasScrollRoom(box(200), -5)).toBe(true);
    expect(hasScrollRoom(box(0), -5)).toBe(false);
    expect(hasScrollRoom(box(-20), -5)).toBe(false);
  });

  it("none when everything shows, or nothing moves", () => {
    const short = { position: 0, content: 300, view: 300 };
    expect(hasScrollRoom(short, 5)).toBe(false);
    expect(hasScrollRoom(short, -5)).toBe(false);
    expect(hasScrollRoom(box(100), 0)).toBe(false);
  });
});

const form = { y: box(0) };
const chips = { x: box(100) };

describe("canScroll", () => {
  it("goes by the larger of the two directions", () => {
    expect(canScroll([form], 3, 5)).toBe(true);
    expect(canScroll([form], 5, 3)).toBe(false);
    expect(canScroll([chips], 5, 3)).toBe(true);
    expect(canScroll([chips], 3, 5)).toBe(false);
  });

  it("asks every box, the outer ones too", () => {
    expect(canScroll([{ y: box(200) }, form], 0, 5)).toBe(true);
    expect(canScroll([{ y: box(200) }], 0, 5)).toBe(false);
    expect(canScroll([], 0, 5)).toBe(false);
  });
});

describe("canSwipe", () => {
  it("lets a wobble before an upward swipe through", () => {
    // At the top of a form: down or sideways has no room, up has.
    for (const [x, y] of [
      [0, 0],
      [2, 0],
      [0, -2],
    ]) {
      expect(canSwipe([form], x, y)).toBe(true);
    }
    expect(canSwipe([form], 0, 4)).toBe(true);
    expect(canSwipe([form], 0, -4)).toBe(false);
    expect(canSwipe([form], 4, 0)).toBe(false);
  });

  it("stops the first move where nothing scrolls", () => {
    const short = { y: { position: 0, content: 300, view: 300 } };
    expect(canSwipe([], 0, 1)).toBe(false);
    expect(canSwipe([short], 0, 1)).toBe(false);
  });
});
