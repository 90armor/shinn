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
  /** The sheet's height, in px (0 when unknown). */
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
 * What a release does: "ignore" for another pointer (the drag goes on),
 * "stay" when the browser cancelled the gesture or `shouldCloseSheet` says
 * no, "close" otherwise. A release more than STALE_MOVE_MS after the last
 * move counts as a stop, so its speed is 0.
 */
export function releaseSheetDrag(
  state: SheetDragState,
  release: SheetRelease,
): "close" | "stay" | "ignore" {
  if (release.pointerId !== state.pointerId) return "ignore";
  if (release.cancelled) return "stay";
  const stale = release.time - state.lastTime > STALE_MOVE_MS;
  return shouldCloseSheet({
    dragY: state.dragY,
    height: release.height,
    velocity: stale ? 0 : state.velocity,
  })
    ? "close"
    : "stay";
}
