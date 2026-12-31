"use client";

import { useEffect, type RefObject } from "react";

/** Sent on `document` once a dialog that dimmed the bars is closed or gone. */
export const UNDIMMED_EVENT = "shinn:bars-undimmed";

/**
 * While `open`, tells Safari the dimmed page's colour. iOS paints the status
 * bar and what is behind Safari's toolbar in the background colour of a fixed
 * element at that edge of the page, and does not see a dialog's backdrop, so
 * they stayed white. Two strips carry the colour and draw nothing
 * (`.dim-edge` in globals.css). A popover, as only the top layer is over the
 * backdrop, and in the dialog, as what is outside it is inert; a new one each
 * time, or Safari may keep the old colour. Apple does not document any of this
 * (docs/decisions/ui.md › Status bar dimmed with a pop-up). Afterwards
 * `UNDIMMED_EVENT` asks RefreshStatusBar for the page's colour: a "close" event
 * would not do, as a dialog removed while open sends none to the page.
 * Call it after the effect that opens the dialog.
 */
export function useDimEdges(
  dialogRef: RefObject<HTMLDialogElement | null>,
  open: boolean,
): void {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const edges = "popover" in HTMLElement.prototype ? ["top", "bottom"] : [];
    const strips = edges.map((edge) => {
      const strip = document.createElement("div");
      strip.className = "dim-edge";
      strip.dataset.edge = edge;
      strip.popover = "manual";
      strip.ariaHidden = "true";
      dialog.append(strip);
      strip.showPopover();
      return strip;
    });
    return () => {
      strips.forEach((strip) => strip.remove());
      // This runs before the effect that closes the dialog.
      requestAnimationFrame(() =>
        document.dispatchEvent(new Event(UNDIMMED_EVENT)),
      );
    };
  }, [dialogRef, open]);
}
