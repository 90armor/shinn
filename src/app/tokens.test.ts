import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every color token in globals.css is light-dark(<light>, <dark>). This test
// checks WCAG 2.x contrast for the pairs the design system relies on, in both
// themes (docs/DESIGN_SYSTEM.md, docs/decisions/ui.md › Design tokens).

type Theme = "light" | "dark";
type TokenValues = Record<Theme, string>;

const TOKEN_VALUE =
  /^light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i;

function parseTokens(css: string): {
  tokens: Map<string, TokenValues>;
  invalid: string[];
} {
  // The first `@theme {` block; `@theme inline {` holds only fonts.
  const block = /@theme\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const tokens = new Map<string, TokenValues>();
  const invalid: string[] = [];
  // Any token name (digits, capitals), so none skips the dark-value check.
  for (const [, name, value] of block.matchAll(
    /--color-([^:\s]+):\s*([^;]+);/g,
  )) {
    if (name === "*") continue; // `--color-*: initial` resets the palette.
    const match = TOKEN_VALUE.exec(value.trim());
    if (match) tokens.set(name, { light: match[1], dark: match[2] });
    else invalid.push(`${name}: not light-dark(#rrggbb, #rrggbb)`);
  }
  return { tokens, invalid };
}

// WCAG 2.x relative luminance of a #rrggbb color.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const NON_TEXT = 3;

// [foreground, background, minimum]
const PAIRS: [string, string, number][] = [
  ["ink", "paper", TEXT],
  ["ink", "surface", TEXT],
  ["muted", "paper", TEXT],
  ["muted", "surface", TEXT],
  // primary is link and ghost-button text.
  ["primary", "paper", TEXT],
  ["primary", "surface", TEXT],
  ...["owe", "owed", "warning", "danger"].flatMap((state) =>
    ["paper", "surface", `${state}-subtle`].map(
      (bg): [string, string, number] => [state, bg, TEXT],
    ),
  ),
  ["on-primary", "primary", TEXT],
  ["on-primary", "primary-hover", TEXT],
  ["on-primary", "danger", TEXT],
  ["on-primary", "danger-hover", TEXT],
  // Control borders and the focus ring (WCAG 1.4.11).
  ["border-strong", "surface", NON_TEXT],
  ["border-strong", "paper", NON_TEXT],
  ["focus", "paper", NON_TEXT],
  ["focus", "surface", NON_TEXT],
];

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
const { tokens, invalid } = parseTokens(css);

describe("contrast math", () => {
  it("matches known WCAG ratios", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrast("#8c8479", "#8c8479")).toBe(1);
    expect(contrast("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });
});

describe("color tokens", () => {
  it("each have a light and a dark value", () => {
    expect(invalid).toEqual([]);
    expect(tokens.size).toBeGreaterThan(0);
  });

  it("are all declared in the @theme block", () => {
    // A --color-* declared anywhere else (`@theme inline`, `:root`) would
    // skip the dark-value and contrast checks.
    const declared = [...css.matchAll(/--color-([^:\s]+):/g)]
      .map(([, name]) => name)
      .filter((name) => name !== "*")
      .sort();
    const parsed = [
      ...tokens.keys(),
      ...invalid.map((entry) => entry.split(":")[0]),
    ].sort();
    expect(declared).toEqual(parsed);
  });

  it("include every token a contrast pair names", () => {
    const named = [...new Set(PAIRS.flatMap(([fg, bg]) => [fg, bg]))];
    expect(named.filter((name) => !tokens.has(name))).toEqual([]);
  });

  describe.each(["light", "dark"] as const)("%s theme", (theme) => {
    it.each(PAIRS)("%s on %s ≥ %s:1", (fg, bg, min) => {
      const front = tokens.get(fg);
      const back = tokens.get(bg);
      expect(front, `token ${fg}`).toBeDefined();
      expect(back, `token ${bg}`).toBeDefined();
      if (!front || !back) return;
      const ratio = contrast(front[theme], back[theme]);
      expect(
        ratio,
        `${fg} on ${bg} (${theme}): ${ratio.toFixed(2)} < ${min}`,
      ).toBeGreaterThanOrEqual(min);
    });
  });
});
