"use client";

import { useEffect } from "react";
import { hasScrollRoom } from "@/lib/scrollRoom";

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
    let from: Touch | null = null;

    function onTouchStart(event: TouchEvent) {
      from = event.touches.length === 1 ? event.touches[0] : null;
    }

    function onTouchMove(event: TouchEvent) {
      const touch = event.touches[0];
      // Two fingers zoom; zoomed in, one finger moves what is seen.
      if (event.touches.length > 1 || !from || !touch || isZoomed()) return;
      const byX = from.clientX - touch.clientX;
      const byY = from.clientY - touch.clientY;
      from = touch;
      stopUnlessScrolls(event, byX, byY);
    }

    function onWheel(event: WheelEvent) {
      // With ctrl it is a zoom, a trackpad's pinch too.
      if (event.ctrlKey || isZoomed()) return;
      stopUnlessScrolls(event, event.deltaX, event.deltaY);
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

function isZoomed(): boolean {
  return (window.visualViewport?.scale ?? 1) > 1.01;
}

function stopUnlessScrolls(event: Event, byX: number, byY: number) {
  // Once the browser scrolls it can't be stopped, and need not be.
  if (!event.cancelable) return;
  const sideways = Math.abs(byX) > Math.abs(byY);
  let el = event.target instanceof Element ? event.target : null;
  // A finger along the text being typed moves the cursor.
  if (sideways && el instanceof HTMLInputElement) return;
  for (; el && el !== document.body; el = el.parentElement) {
    const style = getComputedStyle(el);
    const overflow = sideways ? style.overflowX : style.overflowY;
    if (overflow !== "auto" && overflow !== "scroll") continue;
    const box = sideways
      ? {
          position: el.scrollLeft,
          content: el.scrollWidth,
          view: el.clientWidth,
        }
      : {
          position: el.scrollTop,
          content: el.scrollHeight,
          view: el.clientHeight,
        };
    if (hasScrollRoom(box, sideways ? byX : byY)) return;
  }
  event.preventDefault();
}
