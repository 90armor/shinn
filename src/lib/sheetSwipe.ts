export type SheetDrag = {
  /** How far the sheet was dragged down, in px (negative: up). */
  dragY: number;
  /** The sheet's height, in px (0 when unknown). */
  height: number;
  /** Downward speed at release, in px per ms (negative: moving up). */
  velocity: number;
};

/** A flick closes the sheet only past this drag, so a tap or a wobble never does. */
export const FLICK_MIN_DRAG = 48;

/** Downward speed (px per ms) that counts as a flick. */
export const FLICK_VELOCITY = 0.5;

/**
 * Whether a bottom sheet dragged down by its handle closes on release: a drag
 * past a quarter of its height, or a quick downward flick past
 * FLICK_MIN_DRAG. A finger still moving up at release keeps it open (the user
 * changed their mind), and so does any upward drag.
 */
export function shouldCloseSheet({
  dragY,
  height,
  velocity,
}: SheetDrag): boolean {
  if (dragY <= 0 || velocity < 0) return false;
  if (height > 0 && dragY >= height / 4) return true;
  return dragY >= FLICK_MIN_DRAG && velocity >= FLICK_VELOCITY;
}

/** A release this long after the last move is a stop, not a flick (ms). */
export const STALE_MOVE_MS = 100;

/** One pointer dragging the sheet: where it started, where it is, how fast. */
export type SheetDragState = {
  pointerId: number;
  startY: number;
  dragY: number;
  lastY: number;
  lastTime: number;
  velocity: number;
};

export type SheetRelease = {
  pointerId: number;
  time: number;
  /** The sheet's height (at "half", if it has levels), in px (0 when unknown). */
  height: number;
  /** pointercancel or lost pointer capture: the browser took the gesture. */
  cancelled: boolean;
};

/** A drag that starts at `y` (px) at `time` (ms). */
export function startSheetDrag(
  pointerId: number,
  y: number,
  time: number,
): SheetDragState {
  return {
    pointerId,
    startY: y,
    dragY: 0,
    lastY: y,
    lastTime: time,
    velocity: 0,
  };
}

/**
 * The drag after a move to `y` at `time`; the speed is the last move's. A
 * move of another pointer (a second finger) leaves it unchanged.
 */
export function moveSheetDrag(
  state: SheetDragState,
  pointerId: number,
  y: number,
  time: number,
): SheetDragState {
  if (pointerId !== state.pointerId) return state;
  const elapsed = time - state.lastTime;
  return {
    ...state,
    dragY: y - state.startY,
    lastY: y,
    lastTime: time,
    velocity: elapsed > 0 ? (y - state.lastY) / elapsed : state.velocity,
  };
}

/**
 * Where a sheet rests: "half" and "full" for one that can be pulled up, null
 * for one as high as its content.
 */
export type SheetLevel = "half" | "full" | null;

/**
 * How a sheet at `level` looks with the finger `dragY` px down from where it
 * took hold: `pull` from half (0) to full height (1), then `down`, the px it
 * is moved down whole. `range` is the px its top moves from half to full.
 */
export function sheetUnderFinger(
  level: SheetLevel,
  dragY: number,
  range: number,
): { pull: number; down: number } {
  if (level === null) return { pull: 0, down: Math.max(0, dragY) };
  const fromHalf = level === "full" ? dragY - range : dragY;
  const pull = range > 0 ? -fromHalf / range : 0;
  return {
    pull: Math.min(1, Math.max(0, pull)),
    down: Math.max(0, fromHalf),
  };
}

/**
 * What a release does: "ignore" for another pointer (the drag goes on),
 * "stay" when the browser cancelled the gesture or the drag was too short,
 * "close" as `shouldCloseSheet` says, "half" or "full" for a sheet that goes to
 * its other level: a quarter of the way or a quick flick, as for closing. From
 * "full" it closes only when dragged past "half". A release more than
 * STALE_MOVE_MS after the last move counts as a stop, so its speed is 0.
 */
export function releaseSheetDrag(
  state: SheetDragState,
  release: SheetRelease,
  level: SheetLevel = null,
  range = 0,
): "close" | "stay" | "ignore" | "half" | "full" {
  if (release.pointerId !== state.pointerId) return "ignore";
  if (release.cancelled) return "stay";
  const { dragY } = state;
  const { height } = release;
  const stale = release.time - state.lastTime > STALE_MOVE_MS;
  const velocity = stale ? 0 : state.velocity;
  if (level === "half" && dragY < 0) {
    // The same rule, upwards.
    const up = { dragY: -dragY, height: range, velocity: -velocity };
    return shouldCloseSheet(up) ? "full" : "stay";
  }
  if (level === "full") {
    if (shouldCloseSheet({ dragY: dragY - range, height, velocity }))
      return "close";
    return dragY > range || shouldCloseSheet({ dragY, height: range, velocity })
      ? "half"
      : "stay";
  }
  return shouldCloseSheet({ dragY, height, velocity }) ? "close" : "stay";
}

/**
 * Whether a sheet as high as `content` px opens at half: only when it would
 * fill most of the window. A shorter one, pulled up, would be mostly empty.
 */
export function opensAtHalf(content: number, windowHeight: number): boolean {
  return content > windowHeight * 0.75;
}
