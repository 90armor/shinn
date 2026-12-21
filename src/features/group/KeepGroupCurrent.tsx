"use client";

import { useEffect, useRef } from "react";
import { refreshIfChangedAction } from "./actions";

/** How often a visible group page asks for other people's changes. */
const CHECK_MS = 15_000;

/**
 * On the group page (renders nothing): asks the server whether the group
 * changed since `updatedAt` (ISO instant, what the page shows), and the page
 * re-renders if so. Every CHECK_MS while the tab is visible, when the tab is
 * shown again, and when Back shows a page Next had kept hidden. No check is
 * sent while a dialog is open: the row it belongs to could go, with what was
 * typed. (An answer already on its way still can; a known limit.)
 * Effect-only: the logic is groupChanged (unit-tested); E2E covers the rest.
 */
export function KeepGroupCurrent({
  groupId,
  updatedAt,
}: {
  groupId: string;
  updatedAt: string;
}) {
  // One check at a time: Server Actions queue, and so would a save.
  const checking = useRef(false);
  const shown = useRef<string>(undefined);

  useEffect(() => {
    const check = () => {
      if (
        checking.current ||
        document.visibilityState !== "visible" ||
        document.querySelector("dialog[open]")
      ) {
        return;
      }
      checking.current = true;
      refreshIfChangedAction(groupId, updatedAt)
        .catch(() => {}) // Offline or a server error: the next check asks again.
        .finally(() => {
          checking.current = false;
        });
    };
    // Run again for the same data: the page was hidden (Activity) and is back.
    if (shown.current === updatedAt) check();
    shown.current = updatedAt;

    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [groupId, updatedAt]);
  return null;
}
