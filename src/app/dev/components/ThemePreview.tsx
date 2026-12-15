"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/Button";

const THEMES = [
  ["light", "Light"],
  ["dark", "Dark"],
] as const;

type Theme = (typeof THEMES)[number][0];

// Dev-only: sets data-theme on <html>, which the :root color-scheme rules in
// globals.css switch on. Nothing is stored; leaving the page removes it.
export function ThemePreview() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    return () => {
      delete root.dataset.theme;
    };
  }, [theme]);

  return (
    <div
      role="group"
      aria-label="Preview theme"
      className="flex items-center gap-2"
    >
      <span className="text-sm text-muted">Preview theme</span>
      {THEMES.map(([value, label]) => (
        <Button
          key={value}
          variant={theme === value ? "primary" : "secondary"}
          aria-pressed={theme === value}
          onClick={() => setTheme(value)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}
