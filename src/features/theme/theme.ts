/**
 * Theme choice on this device: System (the default; follows the OS through
 * `:root { color-scheme: light dark }`, no script), Light or Dark (the
 * `data-theme` attribute on <html>). Device-only, kept in localStorage, never
 * in the DB (docs/decisions/ui.md › Theme choice). Everything here is pure;
 * the storage and the element are passed in.
 */
export type Theme = "system" | "light" | "dark";

/** Holds "light" or "dark"; System is the key removed. */
export const THEME_KEY = "shinn.theme";

export const THEMES: readonly { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** The parts of `Storage` used here, so tests can pass a fake. */
export type ThemeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Exactly "light" or "dark"; anything else (old versions, hand edits) is null. */
export function parseStoredTheme(raw: string | null): "light" | "dark" | null {
  return raw === "light" || raw === "dark" ? raw : null;
}

/**
 * The stored choice, or System. Getting localStorage can throw (blocked site
 * data), and so can reading it, hence the getter.
 */
export function readThemeChoice(getStorage: () => ThemeStorage): Theme {
  try {
    return parseStoredTheme(getStorage().getItem(THEME_KEY)) ?? "system";
  } catch {
    return "system";
  }
}

/** Light/Dark are stored; System removes the key. A storage that throws is ignored. */
export function saveThemeChoice(
  getStorage: () => ThemeStorage,
  choice: Theme,
): void {
  try {
    const storage = getStorage();
    if (choice === "system") storage.removeItem(THEME_KEY);
    else storage.setItem(THEME_KEY, choice);
  } catch {
    // The theme still applies to this page; it just isn't remembered.
  }
}

/** `data-theme` on <html> → the choice it shows; none or unknown is System. */
export function themeFromAttribute(value: string | null): Theme {
  return parseStoredTheme(value) ?? "system";
}

/** Sets `data-theme` for Light/Dark, removes it for System. */
export function applyTheme(
  root: Pick<Element, "setAttribute" | "removeAttribute">,
  choice: Theme,
): void {
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
}

/**
 * Puts a stored Light/Dark back on <html> (React's dev remount clears it).
 * Nothing stored, a bad value or blocked storage changes nothing, so a choice
 * made on this page while storage is blocked is kept.
 */
export function restoreStoredTheme(
  getStorage: () => ThemeStorage,
  root: Pick<Element, "setAttribute" | "removeAttribute">,
): void {
  const stored = readThemeChoice(getStorage);
  if (stored !== "system") applyTheme(root, stored);
}

/**
 * Runs in <head> before first paint (src/app/layout.tsx), so a stored choice
 * never shows a frame of the other theme. Holds no data but the key; any error
 * (blocked storage) leaves System.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

/** The browser's localStorage; a getter, since even reaching it can throw. */
export const themeStorage = (): ThemeStorage => window.localStorage;
