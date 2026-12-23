"use client";

import { useCallback, useEffect, useRef } from "react";

/** A second press this soon after the last one, this near it, is a double tap. */
export const REPEAT_TAP_MS = 1000;
/** About a fingertip. */
export const REPEAT_TAP_PX = 40;

/** Where (viewport px) and when (ms, any clock) something was pressed. */
export type Press = { time: number; x: number; y: number };

/** Whether `press` is the second tap of a double tap that began with `last`. */
export function isRepeatTap(last: Press | null, press: Press): boolean {
  return (
    last !== null &&
    press.time - last.time < REPEAT_TAP_MS &&
    Math.hypot(press.x - last.x, press.y - last.y) <= REPEAT_TAP_PX
  );
}

/**
 * For a button that saves at once and can appear under a finger (Mark paid
 * when a dialog above it closes, a toast's Undo): the returned function says
 * whether the click being handled is the second tap of a double tap, whatever
 * the first one hit. Never true for the keyboard. Other buttons don't need
 * it: a form's button is disabled while it saves, and a delete asks first.
 */
export function useRepeatTap(): () => boolean {
  const last = useRef<Press | null>(null);
  const repeat = useRef(false);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // detail 0: the keyboard, or a click made by code.
      if (event.detail === 0) {
        repeat.current = false;
        return;
      }
      const press = {
        time: performance.now(),
        x: event.clientX,
        y: event.clientY,
      };
      repeat.current = isRepeatTap(last.current, press);
      // The first tap stays the one to compare with, so tapping on does not
      // keep the button dead for longer than REPEAT_TAP_MS.
      if (!repeat.current) last.current = press;
    };
    // On window, capturing: before React's own handlers, and also for a click
    // that something stops on its way.
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);
  return useCallback(() => repeat.current, []);
}
