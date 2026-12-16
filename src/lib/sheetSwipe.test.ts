import { describe, expect, it } from "vitest";
import { FLICK_MIN_DRAG, FLICK_VELOCITY, shouldCloseSheet } from "./sheetSwipe";

describe("shouldCloseSheet", () => {
  const height = 600;

  it("closes once the sheet was dragged down a quarter of its height", () => {
    expect(shouldCloseSheet({ dragY: 150, height, velocity: 0 })).toBe(true);
    expect(shouldCloseSheet({ dragY: 400, height, velocity: 0 })).toBe(true);
  });

  it("springs back from a slow drag shorter than a quarter", () => {
    expect(shouldCloseSheet({ dragY: 149, height, velocity: 0 })).toBe(false);
    expect(shouldCloseSheet({ dragY: 0, height, velocity: 0 })).toBe(false);
  });

  it("closes on a quick downward flick past the minimum drag", () => {
    expect(
      shouldCloseSheet({
        dragY: FLICK_MIN_DRAG,
        height,
        velocity: FLICK_VELOCITY,
      }),
    ).toBe(true);
  });

  it("ignores a flick shorter than the minimum drag (a tap or a wobble)", () => {
    expect(
      shouldCloseSheet({
        dragY: FLICK_MIN_DRAG - 1,
        height,
        velocity: FLICK_VELOCITY * 2,
      }),
    ).toBe(false);
  });

  it("springs back when the finger was moving up at release, even past a quarter", () => {
    expect(shouldCloseSheet({ dragY: 200, height, velocity: -0.3 })).toBe(
      false,
    );
  });

  it("never closes on an upward drag", () => {
    expect(shouldCloseSheet({ dragY: -300, height, velocity: 2 })).toBe(false);
  });

  it("uses the drag alone when the height is unknown (0)", () => {
    expect(shouldCloseSheet({ dragY: 10, height: 0, velocity: 0 })).toBe(false);
    expect(
      shouldCloseSheet({ dragY: 200, height: 0, velocity: FLICK_VELOCITY }),
    ).toBe(true);
  });
});
