"use client";

import { useEffect } from "react";

/**
 * Keeps the iPhone's status bar in the page's colour when the theme changes.
 * iOS takes that colour from an element fixed to the top of the page, and looks
 * only when one comes or goes, not when colours alone change: opened light, the
 * bar of the home screen app stayed white over the dark page. So each change
 * adds a strip in the page's colour (`.status-bar` in globals.css) for two
 * frames. A change while the app is in the background gets its strip when the
 * app comes back. E2E covers it, up to what iOS makes of it. Apple does not document it (docs/decisions/ui.md › Status bar follows the
 * theme). It renders nothing.
 */
export function RefreshStatusBar(): null {
  useEffect(() => {
    let strip: HTMLElement | null = null;
    let frame = 0;
    let changedWhileHidden = false;

    function clear() {
      cancelAnimationFrame(frame);
      strip?.remove();
      strip = null;
    }

    function refresh() {
      clear();
      changedWhileHidden = document.visibilityState === "hidden";
      if (changedWhileHidden) return;
      strip = document.createElement("div");
      strip.className = "status-bar";
      strip.dataset.statusBar = "";
      strip.ariaHidden = "true";
      // Over an open dialog only the top layer is on top.
      const overDialog =
        "popover" in HTMLElement.prototype &&
        document.querySelector("dialog[open]") !== null;
      if (overDialog) strip.popover = "manual";
      document.body.append(strip);
      if (overDialog) strip.showPopover();
      // The first callback can still come before the strip is painted.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(clear);
        });
      });
    }

    function refreshIfMissed() {
      if (changedWhileHidden) refresh();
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
    return () => {
      choice.disconnect();
      osTheme.removeEventListener("change", refresh);
      document.removeEventListener("visibilitychange", refreshIfMissed);
      clear();
    };
  }, []);

  return null;
}
