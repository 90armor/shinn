"use client";

import { useId, useLayoutEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/Button";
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
 * System / Light / Dark, in the root layout's footer. The server can't see the
 * theme, so before hydration no button is pressed (and a click does nothing,
 * like the Modal openers); the theme itself is already right by then.
 */
export function ThemeChoice() {
  const current = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const labelId = useId();

  // In dev, Strict Mode's remount clears <html> attributes React doesn't
  // manage (preventing-flash-before-hydration.md › Re-applying attributes in
  // development); put a stored choice back. Never removes one: with storage
  // blocked, a choice made on this page must survive a new copy mounting.
  useLayoutEffect(() => {
    restoreStoredTheme(themeStorage, document.documentElement);
  }, []);

  function choose(choice: Theme) {
    applyTheme(document.documentElement, choice);
    saveThemeChoice(themeStorage, choice);
  }

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex flex-wrap items-center gap-2"
    >
      <span id={labelId} className="text-sm text-muted">
        Theme
      </span>
      {THEMES.map(({ value, label }) => {
        const selected = current === value;
        return (
          <Button
            key={value}
            variant={selected ? "primary" : "secondary"}
            aria-pressed={current === null ? undefined : selected}
            onClick={() => choose(value)}
          >
            {/* Not color alone: the chosen one also carries a check mark. */}
            {selected && <span aria-hidden="true">✓</span>}
            {label}
          </Button>
        );
      })}
    </div>
  );
}
