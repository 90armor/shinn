"use client";

import { useEffect } from "react";
import { canScroll, canSwipe, type Scroller } from "@/lib/scrollRoom";
import { KEYBOARD_MIN_PX } from "@/lib/sheetKeyboard";

/**
 * While `open`, a swipe or the mouse wheel in a dialog or on its backdrop
 * never moves the page behind. It is stopped unless something under it can
 * scroll that way; at the end of that, `overscroll-contain` on it takes over.
 * Not CSS alone: Safari ignores that on a box with nothing to scroll (WebKit
 * bug 243452). Not `overflow: hidden` on the page: that can shift it.
 */
export function usePageStaysStill(open: boolean): void {
  useEffect(() => {
    if (!open) return;
    // Where the finger came down. Numbers, not the Touch: Safari may use the
    // same object again for the next move.
    let start: { x: number; y: number } | null = null;

    function onTouchStart({ touches }: TouchEvent) {
      const [touch] = touches;
      start =
        touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    }

    function onTouchMove(event: TouchEvent) {
      // Two fingers zoom. Once the browser scrolls, it can't be stopped.
      if (!start || event.touches.length > 1 || !event.cancelable) return;
      if (pansTheView()) return;
      const [touch] = event.touches;
      const x = start.x - touch.clientX;
      const y = start.y - touch.clientY;
      // Along the text being typed, a finger moves the cursor.
      if (
        Math.abs(x) > Math.abs(y) &&
        event.target instanceof HTMLInputElement &&
        event.target === document.activeElement
      ) {
        return;
      }
      if (!canSwipe(scrollersAt(event.target), x, y)) event.preventDefault();
    }

    function onWheel(event: WheelEvent) {
      // With ctrl it is a zoom, a trackpad's pinch too.
      if (event.ctrlKey || !event.cancelable || pansTheView()) return;
      if (!canScroll(scrollersAt(event.target), event.deltaX, event.deltaY)) {
        event.preventDefault();
      }
    }

    // Not passive, or preventDefault() would do nothing.
    const active = { passive: false };
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, active);
    document.addEventListener("wheel", onWheel, active);
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("wheel", onWheel);
    };
  }, [open]);
}

/**
 * A swipe is then the only way to see the rest of the dialog: zoomed in, or
 * from sm up (a phone held sideways) with the keyboard over it, where
 * useKeyboardRoom does not make room.
 */
function pansTheView(): boolean {
  const view = window.visualViewport;
  if (!view) return false;
  const covered = document.documentElement.clientHeight - view.height;
  return (
    view.scale > 1.01 ||
    (covered >= KEYBOARD_MIN_PX &&
      window.matchMedia("(width >= 40rem)").matches)
  );
}

/** What scrolls under a finger or the mouse, up to the dialog it is in. */
function scrollersAt(target: EventTarget | null): Scroller[] {
  const scrollers: Scroller[] = [];
  let el = target instanceof Element ? target : null;
  for (; el; el = el.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(el);
    const scrolls = (overflow: string) =>
      overflow === "auto" || overflow === "scroll";
    scrollers.push({
      x: scrolls(overflowX)
        ? {
            position: el.scrollLeft,
            content: el.scrollWidth,
            view: el.clientWidth,
          }
        : undefined,
      y: scrolls(overflowY)
        ? {
            position: el.scrollTop,
            content: el.scrollHeight,
            view: el.clientHeight,
          }
        : undefined,
    });
    if (el instanceof HTMLDialogElement) break;
  }
  return scrollers;
}
