/** Less than any phone keyboard, more than a browser's own bars or rounding. */
export const KEYBOARD_MIN_PX = 100;

/** The visible part of the page (`window.visualViewport`), in px. */
export type VisibleArea = Readonly<{
  offsetTop: number;
  height: number;
  scale: number;
}>;

/**
 * How a bottom sheet makes room for a phone's keyboard, which lies over the
 * page and only shrinks its visible part. `bottom` is where the sheet's space
 * ends. Null: no keyboard. `covered`: how much of the space's bottom is out of
 * view; `height`: the visible height.
 *
 * The height alone says whether the keyboard is up: the browser may also have
 * moved the visible part down, so that little or nothing is covered. Zoomed
 * in, the visible part is small with no keyboard, so that counts as none.
 */
export function keyboardRoom(
  bottom: number,
  { offsetTop, height, scale }: VisibleArea,
): { covered: number; height: number } | null {
  if (scale >= 1.01 || bottom - height < KEYBOARD_MIN_PX) return null;
  return {
    covered: Math.max(0, Math.round(bottom - (offsetTop + height))),
    height: Math.round(height),
  };
}
