"use client";

import { useCallback, useEffect, useRef } from "react";

/** A second press this soon after the first, this near it, is a double tap. */
export const REPEAT_TAP_MS = 1000;
/** About a fingertip. */
export const REPEAT_TAP_PX = 40;

/** Where (viewport px) and when (ms, any clock) something was pressed. */
export type Press = { time: number; x: number; y: number };

/** The tap a double tap would have begun with, and if the newest one was its second. */
export type Taps = { first: Press | null; repeat: boolean };

export const NO_TAPS: Taps = { first: null, repeat: false };

/** The state after one more click. `detail` is the event's: 0 for the keyboard, or a click made by code. */
export function nextTap(taps: Taps, detail: number, press: Press): Taps {
  if (detail === 0) return { ...taps, repeat: false };
  const { first } = taps;
  const repeat =
    first !== null &&
    press.time - first.time < REPEAT_TAP_MS &&
    Math.hypot(press.x - first.x, press.y - first.y) <= REPEAT_TAP_PX;
  // The first tap stays the one to compare with, so tapping on does not keep
  // the button dead for longer than REPEAT_TAP_MS.
  return { first: repeat ? first : press, repeat };
}

/**
 * For a button that saves at once and can appear under a finger (Mark paid
 * when a dialog above it closes, a toast's Undo): the returned function says
 * whether the click being handled is the second tap of a double tap, whatever
 * the first one hit. Never true for the keyboard. Other buttons don't need
 * it: a form's button is disabled while it saves, and a delete asks first.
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
