import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Every color token in globals.css is light-dark(<light>, <dark>). This test
// checks WCAG 2.x contrast for the pairs the design system relies on, in both
// themes (docs/DESIGN_SYSTEM.md, docs/decisions/ui.md › Design tokens), and
// that every `backdrop:bg-<token>` dims the page in both themes.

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
  // Text in and under a borderless field, and the selected segment.
  ["ink", "field", TEXT],
  ["muted", "field", TEXT],
  ["primary", "field", TEXT],
  ["danger", "field", TEXT],
  ["ink", "segment", TEXT],
  // Secondary button and its hover, and the chosen pill.
  ["ink", "button", TEXT],
  ["ink", "button-hover", TEXT],
  ["ink", "chosen", TEXT],
  // A toast: its text, icon, ✕ and focus ring.
  ["ink", "toast", TEXT],
  ["muted", "toast", TEXT],
  ["owed", "toast", NON_TEXT],
  ["danger", "toast", NON_TEXT],
  ["focus", "toast", NON_TEXT],
  // Control borders and the focus ring (WCAG 1.4.11).
  ["border-strong", "field", NON_TEXT],
  ["border-strong", "surface", NON_TEXT],
  ["border-strong", "paper", NON_TEXT],
  ["focus", "paper", NON_TEXT],
  ["focus", "surface", NON_TEXT],
  ["focus", "field", NON_TEXT],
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
    // `.glass-panel` only swaps a token for its own --color-glass-* one.
    const own = css.replace(
      /--color-([a-z-]+): var\(--color-glass-\1\);/g,
      (line, name) => (tokens.has(name) ? "" : line),
    );
    const declared = [...own.matchAll(/--color-([^:\s]+):/g)]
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

/** `front` at `share` opacity over `back`. */
const mix = (front: string, back: string, share: number) =>
  "#" +
  [1, 3, 5]
    .map((i) => {
      const [f, b] = [front, back].map((c) => parseInt(c.slice(i, i + 2), 16));
      return Math.round(f * share + b * (1 - share))
        .toString(16)
        .padStart(2, "0");
    })
    .join("");

/** A `--glass-*` fill in globals.css: its colour and how solid it is. */
function glassFill(name: string, theme: Theme): { hex: string; share: number } {
  const value = new RegExp(`--${name}: light-dark\\(([^;]+)\\);`).exec(
    css,
  )?.[1];
  const [light, dark] = [...(value ?? "").matchAll(/rgb\(([^)]+)\)/g)];
  const [rgb, share] = (theme === "light" ? light : dark)[1].split(" / ");
  const hex = rgb
    .split(" ")
    .map((part) => Number(part).toString(16).padStart(2, "0"))
    .join("");
  return { hex: `#${hex}`, share: Number(share) };
}

// The ground of a Modal and the Menu is see-through over the blurred, dimmed
// page (`--glass-panel` in globals.css, the scrim in Modal.tsx). Text must read even over
// the darkest thing there, in dark the lightest: a primary button. Under the
// blur a 48px high one keeps at most 61% of its colour, erf(24 / (28 × √2)).
describe("a Modal's glass ground", () => {
  const modal = readFileSync(
    join(process.cwd(), "src/components/Modal.tsx"),
    "utf8",
  );
  const percent = (pattern: RegExp, source: string) =>
    Number(pattern.exec(source)?.[1]) / 100;
  const scrim = percent(/backdrop:bg-scrim\/(\d+)/, modal);

  it("gives Safari's bars the same dimmed page (.dim-edge)", () => {
    expect(percent(/var\(--color-scrim\) (\d+)%/, css)).toBe(scrim);
  });

  const TEXTS = ["ink", "muted", "owe", "owed", "warning", "danger"];

  // Modal.tsx's dimmer and Drawer.tsx's (the Menu).
  const menuScrim = percent(
    /backdrop:bg-scrim\/(\d+)/,
    readFileSync(join(process.cwd(), "src/components/Drawer.tsx"), "utf8"),
  );

  it("dims the bars the same under the Menu", () => {
    expect(menuScrim).toBe(scrim);
  });

  it.each([
    ["Modal", "light", scrim],
    ["Modal", "dark", scrim],
    ["Menu", "light", menuScrim],
    ["Menu", "dark", menuScrim],
  ] as const)("keeps text readable, %s, %s", (_, theme, scrim) => {
    const value = (name: string) => tokens.get(name)![theme];
    const page = mix(value("primary"), value("paper"), 0.61);
    const glass = glassFill("glass-panel", theme);
    const ground = mix(
      glass.hex,
      mix(value("scrim"), page, scrim),
      glass.share,
    );
    // Over an empty page it is the solid `glass`, which strips in it use.
    const plain = mix(
      glass.hex,
      mix(value("scrim"), value("paper"), scrim),
      glass.share,
    );
    expect(contrast(plain, value("glass"))).toBeLessThan(1.03);
    const low = [
      ...TEXTS.map((name) => [name, ground, TEXT] as const),
      ["focus", ground, NON_TEXT] as const,
      ["glass-border-strong", ground, NON_TEXT] as const,
      ["glass-border-strong", value("glass-field"), NON_TEXT] as const,
      ...["ink", "muted", "danger"].flatMap((name) => [
        [name, value("glass-field"), TEXT] as const,
        [name, value("glass"), TEXT] as const,
      ]),
      ...["button", "button-hover", "chosen"].map(
        (fill) => ["ink", value(`glass-${fill}`), TEXT] as const,
      ),
    ].filter(([name, back, min]) => !(contrast(value(name), back) >= min));
    expect(low).toEqual([]);
  });
});

// `.glass-float` floats over the page with no scrim. Its text is ink; at
// worst a primary button fills all that is under it.
describe("the floating glass buttons", () => {
  it.each(["light", "dark"] as const)(
    "keep their text readable, %s",
    (theme) => {
      const value = (name: string) => tokens.get(name)![theme];
      const { hex, share } = glassFill("glass-float", theme);
      const ground = mix(hex, value("primary"), share);
      expect(contrast(value("ink"), ground)).toBeGreaterThanOrEqual(TEXT);

      // The phone's open tab: 12% ink on that glass (Tabs.tsx). There the page
      // has faded into paper by a third or more (.edge-fade).
      const faded = mix(value("paper"), value("primary"), 0.33);
      const open = mix(value("ink"), mix(hex, faded, share), 0.12);
      expect(contrast(value("ink"), open)).toBeGreaterThanOrEqual(TEXT);
    },
  );
});

describe("themes", () => {
  const all = [...tokens.entries()];
  const lum = (name: string, theme: Theme): number => {
    const value = tokens.get(name)?.[theme];
    if (!value) throw new Error(`token ${name} missing`);
    return luminance(value);
  };

  it("light: surface is the lightest token and ink darker than the grounds", () => {
    const lighter = all
      .filter(([, v]) => luminance(v.light) > lum("surface", "light"))
      .map(([name]) => name);
    expect(lighter).toEqual([]);
    expect(lum("ink", "light")).toBeLessThan(lum("paper", "light"));
    expect(lum("ink", "light")).toBeLessThan(lum("surface", "light"));
  });

  it("dark: paper is the darkest token except the scrim, surface a step lighter, ink lighter than both", () => {
    // The scrim is an overlay, not a ground: it must be darker than paper to
    // dim the page (the backdrop test below).
    const darker = all
      .filter(([name]) => name !== "scrim")
      .filter(([, v]) => luminance(v.dark) < lum("paper", "dark"))
      .map(([name]) => name);
    expect(darker).toEqual([]);
    expect(lum("surface", "dark")).toBeGreaterThan(lum("paper", "dark"));
    expect(lum("ink", "dark")).toBeGreaterThan(lum("paper", "dark"));
    expect(lum("ink", "dark")).toBeGreaterThan(lum("surface", "dark"));
  });
});

// A modal's backdrop must dim the page in both themes, so the token a
// `backdrop:bg-<token>[/<alpha>]` class uses is darker than paper and surface
// (docs/decisions/ui.md › Modal backdrop scrim). Scans the same files as
// src/components/noRawColors.test.ts.
const BACKDROP_CLASS = /\bbackdrop:bg-([a-z][a-z0-9-]*)(?:\/\d+)?/g;
const BACKDROP_SCAN_DIRS = ["src/components", "src/app", "src/features"];

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(path);
    return /\.(tsx?|css)$/.test(entry.name) ? [path] : [];
  });
}

describe("backdrop", () => {
  const root = process.cwd();
  const uses = BACKDROP_SCAN_DIRS.flatMap((dir) =>
    listSourceFiles(join(root, dir)),
  )
    .map((file) => relative(root, file).replaceAll("\\", "/"))
    .filter(
      (file) => file !== "src/app/globals.css" && !file.endsWith(".test.ts"),
    )
    .flatMap((file) =>
      [...readFileSync(join(root, file), "utf8").matchAll(BACKDROP_CLASS)].map(
        ([, token]) => ({ file, token }),
      ),
    );

  it("classes exist", () => {
    expect(uses.length).toBeGreaterThan(0);
  });

  it("use a token darker than paper and surface in both themes", () => {
    const problems = uses.flatMap(({ file, token }) => {
      const value = tokens.get(token);
      if (!value) return [`${file}: ${token} is not a token`];
      return (["light", "dark"] as const).flatMap((theme) =>
        ["paper", "surface"].flatMap((ground) => {
          const back = tokens.get(ground)?.[theme];
          if (!back) return [`${ground} token missing`];
          return luminance(value[theme]) < luminance(back)
            ? []
            : [
                `${file}: ${token} (${theme}) ${value[theme]} is not darker than ${ground} ${back}`,
              ];
        }),
      );
    });
    expect(problems).toEqual([]);
  });
});

// Split on commas outside brackets: `a light-dark(rgb(1 2 3), rgb(4 5 6)), b`
// has two layers.
function shadowLayers(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")") depth--;
    else if (value[i] === "," && depth === 0) {
      layers.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  layers.push(value.slice(start).trim());
  return layers;
}

const LAYER_COLOR = /light-dark\(\s*rgb\([^()]*\)\s*,\s*rgb\([^()]*\)\s*\)/g;

describe("shadow tokens", () => {
  const block = /@theme\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const shadows = [...block.matchAll(/--shadow-([^:\s]+):\s*([^;]+);/g)];

  it("exist", () => {
    expect(shadows.length).toBeGreaterThan(0);
  });

  it("give every layer one light-dark(rgb(), rgb()) color and no other color", () => {
    const broken = shadows.flatMap(([, name, value]) =>
      shadowLayers(value)
        .filter((layer) => {
          const colors = layer.match(LAYER_COLOR) ?? [];
          const rest = layer.replace(LAYER_COLOR, "");
          return colors.length !== 1 || /rgb\(|#|light-dark\(/.test(rest);
        })
        .map((layer) => `${name}: ${layer}`),
    );
    expect(broken).toEqual([]);
  });
});

// Every `color-scheme` declaration as "<selector> → <value>", where the
// selector is the text between the previous `{`, `}` or `;` and the rule's
// opening `{`. The lookbehind skips `prefers-color-scheme:` in a media query,
// which is not a declaration.
function colorSchemeDeclarations(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "");
  return [
    ...code.matchAll(/(?<![\w-])color-scheme\s*:\s*([^;}]+?)\s*(?=[;}])/g),
  ].map((match) => {
    const open = code.lastIndexOf("{", match.index);
    const head = code.slice(0, open);
    const start = Math.max(
      head.lastIndexOf("{"),
      head.lastIndexOf("}"),
      head.lastIndexOf(";"),
    );
    return `${head.slice(start + 1).trim()} → ${match[1]}`;
  });
}

// Lightning CSS lowers light-dark() into helper variables that a compiled
// color-scheme rule sets, and the tokens resolve once at :root, so the theme
// may be switched only by these :root rules: System (`light dark`, which
// compiles to a prefers-color-scheme block) by default, Light or Dark by the
// data-theme the theme control and the inline script set (docs/decisions/ui.md
// › Dark palette, › Theme choice).
describe("color-scheme", () => {
  it("is set only on :root: System (light dark) by default, or by data-theme", () => {
    expect(colorSchemeDeclarations(css)).toEqual([
      ":root → light dark",
      ':root[data-theme="light"] → light',
      ':root[data-theme="dark"] → dark',
    ]);
  });

  it("does not count prefers-color-scheme in a media query", () => {
    expect(
      colorSchemeDeclarations(
        "@media (prefers-color-scheme: dark) { body { color: red } }",
      ),
    ).toEqual([]);
  });

  it("still sees a declaration inside a media query", () => {
    expect(
      colorSchemeDeclarations(
        "@media (prefers-color-scheme: dark) { :root { color-scheme: dark } }",
      ),
    ).toEqual([":root → dark"]);
  });
});
