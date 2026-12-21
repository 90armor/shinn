"use client";

import {
  useId,
  useLayoutEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  SegmentedControl,
  type SegmentOption,
} from "@/components/SegmentedControl";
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

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/** Screen (System), sun (Light), moon (Dark); the label stays the name. */
const ICONS: Record<Theme, ReactNode> = {
  system: (
    <Icon>
      <rect x="2.5" y="3.5" width="15" height="10" rx="1.5" />
      <path d="M7 16.5h6M10 13.5v3" />
    </Icon>
  ),
  light: (
    <Icon>
      <circle cx="10" cy="10" r="3.25" />
      <path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1.06 1.06M14.24 14.24l1.06 1.06M4.7 15.3l1.06-1.06M14.24 5.76l1.06-1.06" />
    </Icon>
  ),
  dark: (
    <Icon>
      <path d="M16.5 12.2A6.75 6.75 0 0 1 7.8 3.5a6.75 6.75 0 1 0 8.7 8.7Z" />
    </Icon>
  ),
};

const OPTIONS: readonly SegmentOption[] = THEMES.map((theme) => ({
  ...theme,
  icon: ICONS[theme.value],
}));

/**
 * System / Light / Dark as a small bar of icons beside the word Theme, at the bottom of the sidebar (and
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
      layout="inline"
      size="small"
      name={name}
      options={OPTIONS}
      value={current}
      onValueChange={choose}
    />
  );
}
