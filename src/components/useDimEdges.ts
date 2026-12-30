"use client";

import { useEffect } from "react";

/**
 * While `open`, tells Safari the dimmed page's colour. iOS paints the status
 * bar and what is behind Safari's toolbar in the background colour of a fixed
 * element at that edge of the page, and does not see a dialog's backdrop, so
 * they stayed white. Two strips carry the colour and draw nothing
 * (`.dim-edge` in globals.css). A popover, as only the top layer is over the
 * backdrop; a new one each time, or Safari may keep the old colour. Apple does
 * not document any of this (docs/decisions/ui.md › Pop-ups on the iPhone).
 * Call it after the effect that opens the dialog.
 */
export function useDimEdges(open: boolean): void {
  useEffect(() => {
    if (!open || !("popover" in HTMLElement.prototype)) return;
    const strips = ["top", "bottom"].map((edge) => {
      const strip = document.createElement("div");
      strip.className = "dim-edge";
      strip.dataset.edge = edge;
      strip.popover = "manual";
      strip.ariaHidden = "true";
      document.body.append(strip);
      strip.showPopover();
      return strip;
    });
    return () => strips.forEach((strip) => strip.remove());
  }, [open]);
}
