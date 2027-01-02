"use client";

import { useEffect, type RefObject } from "react";
import { keyboardRoom } from "@/lib/sheetKeyboard";
import { PHONE_QUERY } from "./useSheetDrag";

// The sheet's gap to the edges of what is visible, as at its sides (Modal.tsx).
const GAP_PX = 8;

/**
 * Keeps an open phone sheet above the on-screen keyboard. The keyboard covers
 * the page without making it (or `dvh`) smaller: only `visualViewport` tells.
 * While it is up, the dialog gets `--sheet-bottom` (its margin over the
 * keyboard) and `--sheet-room` (the height left for it), which Modal's classes
 * use. When it comes up, the focused field is scrolled to the middle of
 * `[data-modal-body]`; from one field to the next the browser scrolls by
 * itself. E2E covers it (no layout in unit tests).
 */
export function useKeyboardRoom(
  dialogRef: RefObject<HTMLDialogElement | null>,
  open: boolean,
): void {
  useEffect(() => {
    const dialog = dialogRef.current;
    const viewport = window.visualViewport;
    if (!open || !dialog || !viewport) return;

    function clear() {
      dialog?.style.removeProperty("--sheet-bottom");
      dialog?.style.removeProperty("--sheet-room");
    }

    let shownHeight: number | null = null;
    function update() {
      if (!dialog || !viewport) return;
      // Where the dialog's own space ends: measured, since the page's size
      // does not say it the same way in every browser. offsetTop leaves out a
      // swipe's transform.
      const bottom =
        dialog.offsetTop +
        dialog.offsetHeight +
        parseFloat(getComputedStyle(dialog).marginBottom);
      const room = keyboardRoom(bottom, viewport);
      if (!room) {
        shownHeight = null;
        clear();
        return;
      }
      dialog.style.setProperty("--sheet-bottom", `${room.covered + GAP_PX}px`);
      dialog.style.setProperty("--sheet-room", `${room.height - 2 * GAP_PX}px`);
      // Not when only the visible part moved: the user may be scrolling.
      // On a wider window the dialog does not move, and the browser has
      // already brought the field into view.
      if (
        room.height !== shownHeight &&
        window.matchMedia(PHONE_QUERY).matches
      ) {
        showFocusedField(dialog);
      }
      shownHeight = room.height;
    }

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      // Not cleared: the closed sheet still slides out from where it was. Modal
      // clears both before it opens again.
    };
  }, [dialogRef, open]);
}

/** Scrolls only the sheet's body: scrollIntoView would move the page too. */
function showFocusedField(dialog: HTMLDialogElement) {
  const body = dialog.querySelector("[data-modal-body]");
  const field = document.activeElement;
  if (!body || !(field instanceof HTMLInputElement) || !body.contains(field)) {
    return;
  }
  const bodyBox = body.getBoundingClientRect();
  const fieldBox = field.getBoundingClientRect();
  body.scrollTop +=
    fieldBox.top + fieldBox.height / 2 - (bodyBox.top + bodyBox.height / 2);
}
