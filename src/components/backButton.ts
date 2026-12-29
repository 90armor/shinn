"use client";

import { useEffect, useRef } from "react";
import { createDialogHistory } from "./dialogHistory";

const MARK = "shinnDialog";

/** One for the page: every Modal and the Drawer share the browser's history. */
const dialogHistory = createDialogHistory({
  href: () => window.location.href,
  marked: () => {
    const state: unknown = window.history.state;
    return typeof state === "object" && state !== null && MARK in state;
  },
  // Next adds its own state to what we push (app-router.js, pushState).
  push: () => window.history.pushState({ [MARK]: true }, ""),
  mark: () =>
    window.history.replaceState({ ...window.history.state, [MARK]: true }, ""),
  back: () => window.history.back(),
  later: (run, ms) => void window.setTimeout(run, ms),
});

/**
 * Called once from src/instrumentation-client.ts, before Next adds its own
 * popstate listener: the listeners run in the order they were added, and Next
 * must not hear of a Back that only closed a dialog. It would restore the page
 * and drop a save or a redirect that is on its way.
 */
export function listenForBack() {
  window.addEventListener("popstate", (event) => {
    if (dialogHistory.popped()) event.stopImmediatePropagation();
  });
}

let started = false;

/** While `open`, the browser's Back calls `onClose` instead of leaving the page. */
export function useBackCloses(open: boolean, onClose: () => void) {
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
    if (open) dialogHistory.rendered();
  });
  useEffect(() => {
    if (!started) {
      started = true;
      dialogHistory.started();
    }
    return open ? dialogHistory.opened(() => latest.current()) : undefined;
  }, [open]);
}

/** See dialogHistory's leaveFirst. */
export function leaveDialogFirst(go: () => void): boolean {
  return dialogHistory.leaveFirst(go);
}
