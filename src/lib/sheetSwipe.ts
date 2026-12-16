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
