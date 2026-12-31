"use client";

import { useEffect } from "react";
import { topModalDialog } from "@/components/Toast";
import { UNDIMMED_EVENT } from "@/components/useDimEdges";

/**
 * Keeps the iPhone's status bar in the page's colour when the theme changes.
 * iOS takes that colour from an element fixed to the top of the page, and looks
 * only when one comes or goes, not when colours alone change: opened light, the
 * bar of the home screen app stayed white over the dark page. So each change
 * adds a strip in the page's colour (`.status-bar` in globals.css) for two
 * frames. A change while the app is in the background gets its strip when the
 * app comes back, and one in an open dialog (the Theme choice in the Menu) gets
 * another when that closes: with a dialog open, iOS kept the old colour. On
 * phones a Modal that closes gets one as well, so the bar does not stay dimmed
 * (useDimEdges.ts). E2E covers it, up to what iOS makes of it. Apple does not
 * document it (docs/decisions/ui.md › Status bar follows the theme). It renders nothing.
 */
export function RefreshStatusBar(): null {
  useEffect(() => {
    let strip: HTMLElement | null = null;
    let frame = 0;
    let again = false;

    function clear() {
      cancelAnimationFrame(frame);
      strip?.remove();
      strip = null;
    }

    function refresh() {
      clear();
      const hidden = document.visibilityState === "hidden";
      const dialog = topModalDialog();
      again = hidden || dialog !== null;
      if (hidden) return;
      strip = document.createElement("div");
      strip.className = "status-bar";
      strip.dataset.statusBar = "";
      strip.ariaHidden = "true";
      if (dialog && "popover" in strip) {
        // Only the top layer is over a dialog, and what is outside it is inert.
        strip.popover = "manual";
        dialog.append(strip);
        strip.showPopover();
      } else {
        document.body.append(strip);
      }
      // The first callback can still come before the strip is painted.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(clear);
        });
      });
    }

    function refreshIfMissed() {
      if (again) refresh();
    }

    function refreshUndimmed() {
      // Phones only: the strip is solid, and no other window has such a bar.
      if (!window.matchMedia("(width < 48rem)").matches) return;
      if (!topModalDialog()) refresh();
    }

    const osTheme = window.matchMedia("(prefers-color-scheme: dark)");
    // The Theme control, here or in another tab.
    const choice = new MutationObserver(refresh);
    choice.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    osTheme.addEventListener("change", refresh);
    document.addEventListener("visibilitychange", refreshIfMissed);
    // "close" does not bubble, but it can be captured.
    document.addEventListener("close", refreshIfMissed, true);
    document.addEventListener(UNDIMMED_EVENT, refreshUndimmed);
    return () => {
      choice.disconnect();
      osTheme.removeEventListener("change", refresh);
      document.removeEventListener("visibilitychange", refreshIfMissed);
      document.removeEventListener("close", refreshIfMissed, true);
      document.removeEventListener(UNDIMMED_EVENT, refreshUndimmed);
      clear();
    };
  }, []);

  return null;
}
