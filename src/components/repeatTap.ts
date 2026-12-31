"use client";

import { useCallback, useEffect, useRef } from "react";

/** A second press this soon after the last one, this near it, is a double tap. */
const REPEAT_TAP_MS = 1000;
/** About a fingertip. */
const REPEAT_TAP_PX = 40;

/** Where (viewport px) and when (ms, any clock) something was pressed. */
export type Press = { time: number; x: number; y: number };

/** The newest tap, and whether it was the second of a double tap. */
export type Taps = { last: Press | null; repeat: boolean };

export const NO_TAPS: Taps = { last: null, repeat: false };

/** The state after one more click. `detail` is the event's: 0 for the keyboard, or a click made by code. */
export function nextTap(taps: Taps, detail: number, press: Press): Taps {
  if (detail === 0) return { ...taps, repeat: false };
  const { last } = taps;
  const repeat =
    last !== null &&
    press.time - last.time < REPEAT_TAP_MS &&
    Math.hypot(press.x - last.x, press.y - last.y) <= REPEAT_TAP_PX;
  return { last: press, repeat };
}

/**
 * For a button that acts at once and can appear under a finger (Mark paid
 * when a dialog above it closes, a toast's Undo, "Who are you?" and This is
 * me): the returned function says whether the click being handled is the
 * second tap of a double tap, whatever the first one hit. Never true for the
 * keyboard. Other buttons don't need it: a form's button is disabled while it
 * saves, and a delete asks first (but Undo payment's question can come with
 * its red Undo under the row's Undo, so that one asks too).
 */
export function useRepeatTap(): () => boolean {
  const taps = useRef(NO_TAPS);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      taps.current = nextTap(taps.current, event.detail, {
        time: performance.now(),
        x: event.clientX,
        y: event.clientY,
      });
    };
    // On window, capturing: before React's own handlers, and also for a click
    // that something stops on its way.
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);
  return useCallback(() => taps.current.repeat, []);
}
