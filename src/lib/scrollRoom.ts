/** One direction of a scrolling box: how far it is scrolled, all of it, and what shows. */
export type ScrollBox = { position: number; content: number; view: number };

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
