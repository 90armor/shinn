import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOGO_S_PATH } from "@/components/Logo";

// icon.svg is a static file, so it holds raw hex colors (noRawColors.test.ts
// scans only .ts/.tsx/.css). This keeps them equal to the light token values.
const ROOT = process.cwd();
const icon = readFileSync(join(ROOT, "src/app/icon.svg"), "utf8");
const css = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");

function lightToken(name: string): string | undefined {
  return new RegExp(`--color-${name}:\\s*light-dark\\(\\s*(#[0-9a-f]{6})`, "i")
    .exec(css)?.[1]
    ?.toLowerCase();
}

describe("icon.svg", () => {
  it("uses the primary token for the tile and on-primary for the letter", () => {
    expect(lightToken("primary")).toBeDefined();
    expect(lightToken("on-primary")).toBeDefined();
    expect(icon).toContain(
      `<rect width="64" height="64" rx="14" fill="${lightToken("primary")}"/>`,
    );
    expect(icon).toContain(`stroke="${lightToken("on-primary")}"`);
  });

  it("has only the token colors", () => {
    const colors = new Set(icon.toLowerCase().match(/#[0-9a-f]{3,8}\b/g));
    expect(colors).toEqual(
      new Set([lightToken("primary"), lightToken("on-primary")]),
    );
  });

  it("draws the same s as the Logo", () => {
    expect(icon).toContain(`d="${LOGO_S_PATH}"`);
  });
});
