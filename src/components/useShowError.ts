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
  // Only a finished submit makes a new state object. The effect also runs
  // when Back shows a page Next had kept hidden: no scroll then.
  const seen = useRef(state);
  useEffect(() => {
    if (state === seen.current) return;
    seen.current = state;
    if (state.error === null) return;
    formRef.current
      ?.querySelector('[role="alert"], [id$="-error"]')
      ?.scrollIntoView({ block: "center" });
  }, [state]);
  return formRef;
}
