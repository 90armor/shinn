/** One direction of a scrolling box: how far it is scrolled, all of it, and what shows. */
export type ScrollBox = { position: number; content: number; view: number };

/** A box that scrolls sideways (x), up and down (y), or both. */
export type Scroller = { x?: ScrollBox; y?: ScrollBox };

/**
 * A finger wobbles a little before it goes its way. Under this many px its
 * direction says nothing yet.
 */
export const SWIPE_SLOP_PX = 4;

/**
 * Whether a box can still scroll by `delta` px (positive: towards the end).
 * The last pixel does not count: a zoomed browser stops a fraction short.
 */
export function hasScrollRoom(box: ScrollBox, delta: number): boolean {
  if (delta === 0) return false;
  return delta < 0
    ? box.position > 0
    : box.content - box.view - box.position > 1;
}

/** Whether one of the boxes can scroll the way of `x`, `y`, the larger one. */
export function canScroll(scrollers: Scroller[], x: number, y: number) {
  const sideways = Math.abs(x) > Math.abs(y);
  return scrollers.some((scroller) => {
    const box = sideways ? scroller.x : scroller.y;
    return box !== undefined && hasScrollRoom(box, sideways ? x : y);
  });
}

/**
 * canScroll for a finger `x`, `y` px from where it came down. Before it shows
 * a direction, true if any way is open: Safari gives up a whole swipe when its
 * first move is stopped.
 */
export function canSwipe(scrollers: Scroller[], x: number, y: number) {
  if (Math.hypot(x, y) >= SWIPE_SLOP_PX) return canScroll(scrollers, x, y);
  return [-1, 1].some(
    (way) => canScroll(scrollers, way, 0) || canScroll(scrollers, 0, way),
  );
}
