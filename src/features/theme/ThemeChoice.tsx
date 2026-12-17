"use client";

import { useId, useLayoutEffect, useSyncExternalStore } from "react";
import { SegmentedControl } from "@/components/SegmentedControl";
import {
  THEME_KEY,
  THEMES,
  applyTheme,
  readThemeChoice,
  restoreStoredTheme,
  saveThemeChoice,
  themeFromAttribute,
  themeStorage,
  type Theme,
} from "./theme";

/**
 * `data-theme` on <html> is the one source of truth (set by the inline script,
 * a click, or another tab), so the control works even when storage is blocked
 * and every copy of it stays in step.
 */
function subscribe(onChange: () => void): () => void {
  const root = document.documentElement;
  const observer = new MutationObserver(onChange);
  observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  // Another tab changed the choice (key null: it cleared all storage).
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_KEY || event.key === null) {
      applyTheme(root, readThemeChoice(themeStorage));
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    observer.disconnect();
    window.removeEventListener("storage", onStorage);
  };
}

const getSnapshot = (): Theme =>
  themeFromAttribute(document.documentElement.getAttribute("data-theme"));

/**
 * System / Light / Dark as a segmented bar, at the bottom of the sidebar (and
 * so of the phone Menu drawer). The server can't see the theme, so before
 * hydration no segment is checked; the theme itself is already right by then.
 */
export function ThemeChoice() {
  const current = useSyncExternalStore(subscribe, getSnapshot, () => null);
  // Rendered twice (sidebar and Drawer): radios sharing one name would form
  // one group across both copies, so each copy gets its own.
  const name = useId();

  // In dev, Strict Mode's remount clears <html> attributes React doesn't
  // manage (preventing-flash-before-hydration.md › Re-applying attributes in
  // development); put a stored choice back. Never removes one: with storage
  // blocked, a choice made on this page must survive a new copy mounting.
  useLayoutEffect(() => {
    restoreStoredTheme(themeStorage, document.documentElement);
  }, []);

  function choose(choice: string) {
    const theme = themeFromAttribute(choice);
    applyTheme(document.documentElement, theme);
    saveThemeChoice(themeStorage, theme);
  }

  return (
    <SegmentedControl
      label="Theme"
      name={name}
      options={THEMES}
      value={current}
      onValueChange={choose}
      // The sidebar's column is 208px: "System" fits one line only so.
      compact
    />
  );
}
