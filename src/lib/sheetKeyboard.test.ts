import { describe, expect, it } from "vitest";
import { KEYBOARD_MIN_PX, keyboardRoom } from "./sheetKeyboard";

const BOTTOM = 812;
const area = (height: number, offsetTop = 0, scale = 1) => ({
  height,
  offsetTop,
  scale,
});

describe("keyboardRoom", () => {
  it("gives what the keyboard covers and the height left", () => {
    expect(keyboardRoom(BOTTOM, area(432))).toEqual({
      covered: 380,
      height: 432,
    });
  });

  it("covers less when the visible part was moved down", () => {
    expect(keyboardRoom(BOTTOM, area(432, 60))?.covered).toBe(320);
  });

  it("still sees the keyboard when the visible part was moved all the way down", () => {
    expect(keyboardRoom(BOTTOM, area(432, 290))?.covered).toBe(90);
    expect(keyboardRoom(BOTTOM, area(432, 400))).toEqual({
      covered: 0,
      height: 432,
    });
  });

  it("is null with no keyboard, and for less than a keyboard's height", () => {
    expect(keyboardRoom(BOTTOM, area(BOTTOM))).toBeNull();
    expect(keyboardRoom(BOTTOM, area(BOTTOM - KEYBOARD_MIN_PX + 1))).toBeNull();
    expect(keyboardRoom(BOTTOM, area(BOTTOM - KEYBOARD_MIN_PX))).not.toBeNull();
  });

  it("is null while the page is zoomed in", () => {
    expect(keyboardRoom(BOTTOM, area(406, 0, 2))).toBeNull();
  });

  it("rounds to whole pixels", () => {
    expect(keyboardRoom(812.4, area(431.6))).toEqual({
      covered: 381,
      height: 432,
    });
  });
});
