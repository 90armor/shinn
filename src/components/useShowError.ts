"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * For a form that can be longer than the screen: put the returned ref on its
 * <form>, and a submit that ends in an error scrolls the first one into view
 * (a top alert, or a field's error line, whose id ends in "-error" in every
 * field component). Focus stays: a focused field would open a phone's
 * keyboard. E2E covers it (no layout in unit tests).
 */
export function useShowError(state: {
  error: unknown;
}): RefObject<HTMLFormElement | null> {
  const formRef = useRef<HTMLFormElement>(null);
  // The state whose error was scrolled to: a finished submit makes a new one.
  // The effect also runs when a page Next had kept hidden is shown again (Back
  // or a link), and must not go to that old error.
  const shown = useRef<unknown>(null);
  useEffect(() => {
    if (state.error === null || state === shown.current) return;
    shown.current = state;
    formRef.current
      ?.querySelector('[role="alert"], [id$="-error"]')
      ?.scrollIntoView({ block: "center" });
  }, [state]);
  return formRef;
}
