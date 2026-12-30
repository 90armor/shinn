import { describe, expect, it } from "vitest";
import { hasScrollRoom } from "./scrollRoom";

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
