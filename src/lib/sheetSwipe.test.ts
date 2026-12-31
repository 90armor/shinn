import { describe, expect, it } from "vitest";
import {
  FLICK_MIN_DRAG,
  FLICK_VELOCITY,
  moveSheetDrag,
  opensAtHalf,
  releaseSheetDrag,
  sheetUnderFinger,
  shouldCloseSheet,
  startSheetDrag,
  STALE_MOVE_MS,
  type SheetDragState,
  type SheetRelease,
} from "./sheetSwipe";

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

describe("sheet drag tracking", () => {
  const height = 600;
  const release = (state: SheetDragState, over: Partial<SheetRelease> = {}) =>
    releaseSheetDrag(state, {
      pointerId: 1,
      time: state.lastTime,
      height,
      cancelled: false,
      ...over,
    });

  it("tracks the drag distance and the speed of the last move", () => {
    let drag = startSheetDrag(1, 100, 1000);
    expect(drag.dragY).toBe(0);
    drag = moveSheetDrag(drag, 1, 150, 1050);
    drag = moveSheetDrag(drag, 1, 250, 1100);
    expect(drag.dragY).toBe(150);
    expect(drag.velocity).toBe(2);
  });

  it("ignores moves and releases of another pointer (a second finger)", () => {
    const drag = moveSheetDrag(startSheetDrag(1, 100, 0), 1, 300, 10);
    expect(moveSheetDrag(drag, 2, 900, 20)).toEqual(drag);
    expect(release(drag, { pointerId: 2 })).toBe("ignore");
  });

  it("closes on release past a quarter of the height", () => {
    const drag = moveSheetDrag(startSheetDrag(1, 0, 0), 1, 200, 500);
    expect(release(drag)).toBe("close");
  });

  it("springs back when the browser cancels the gesture, however far it went", () => {
    const drag = moveSheetDrag(startSheetDrag(1, 0, 0), 1, 400, 100);
    expect(release(drag, { cancelled: true })).toBe("stay");
  });

  it("drops the flick speed when the finger stopped before release", () => {
    // 60px fast: a flick if released at once, a stop after STALE_MOVE_MS.
    const drag = moveSheetDrag(startSheetDrag(1, 0, 0), 1, 60, 30);
    expect(release(drag, { time: 30 })).toBe("close");
    expect(release(drag, { time: 30 + STALE_MOVE_MS + 1 })).toBe("stay");
  });
});

describe("sheetUnderFinger", () => {
  it("only moves down a sheet without levels", () => {
    expect(sheetUnderFinger(null, 80, 0)).toEqual({ pull: 0, down: 80 });
    expect(sheetUnderFinger(null, -80, 0).down).toBe(0);
  });

  it("from half: up it grows to full and no further, down it moves whole", () => {
    expect(sheetUnderFinger("half", -100, 400)).toEqual({
      pull: 0.25,
      down: 0,
    });
    expect(sheetUnderFinger("half", -500, 400)).toEqual({ pull: 1, down: 0 });
    expect(sheetUnderFinger("half", 60, 400)).toEqual({ pull: 0, down: 60 });
  });

  it("from full: down it shrinks to half first, then moves whole", () => {
    expect(sheetUnderFinger("full", 100, 400)).toEqual({ pull: 0.75, down: 0 });
    expect(sheetUnderFinger("full", 460, 400)).toEqual({ pull: 0, down: 60 });
    expect(sheetUnderFinger("full", -50, 400)).toEqual({ pull: 1, down: 0 });
  });
});

describe("releaseSheetDrag with levels", () => {
  const height = 440;
  const range = 400;
  /** Lets go `dragY` px down at `velocity`; 0 is a stop. */
  const letGo = (
    level: "half" | "full",
    dragY: number,
    velocity = 0,
    cancelled = false,
  ) =>
    releaseSheetDrag(
      { ...startSheetDrag(1, 0, 0), dragY, velocity },
      { pointerId: 1, time: 0, height, cancelled },
      level,
      range,
    );

  it("goes from half to full a quarter of the way up, or on a flick", () => {
    expect(letGo("half", -100)).toBe("full");
    expect(letGo("half", -99)).toBe("stay");
    expect(letGo("half", -FLICK_MIN_DRAG, -FLICK_VELOCITY)).toBe("full");
    // Changed their mind: the finger was going down again.
    expect(letGo("half", -200, 0.2)).toBe("stay");
  });

  it("closes from half as a sheet without levels does", () => {
    expect(letGo("half", height / 4)).toBe("close");
    expect(letGo("half", height / 4 - 1)).toBe("stay");
    expect(letGo("half", FLICK_MIN_DRAG, FLICK_VELOCITY)).toBe("close");
  });

  it("goes from full to half, and closes only from past half", () => {
    expect(letGo("full", 99)).toBe("stay");
    expect(letGo("full", 100)).toBe("half");
    expect(letGo("full", FLICK_MIN_DRAG, FLICK_VELOCITY)).toBe("half");
    expect(letGo("full", range, FLICK_VELOCITY)).toBe("half");
    expect(letGo("full", range + 50, -0.2)).toBe("half");
    expect(letGo("full", range + height / 4)).toBe("close");
  });

  it("stays when the browser took the gesture", () => {
    expect(letGo("half", -300, 0, true)).toBe("stay");
    expect(letGo("full", 700, 0, true)).toBe("stay");
  });
});

describe("opensAtHalf", () => {
  it("only for content that would fill more than three quarters", () => {
    expect(opensAtHalf(600, 800)).toBe(false);
    expect(opensAtHalf(601, 800)).toBe(true);
  });
});
