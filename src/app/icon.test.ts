import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOGO_S_PATH } from "@/components/Logo";

// Static files, drawn once from the same design (docs/decisions/ui.md › App
// icon): its own gradient colors, not tokens, so a palette change leaves it.
const APP = join(process.cwd(), "src/app");

describe("icon.svg", () => {
  it("draws the same s as the Logo", () => {
    expect(readFileSync(join(APP, "icon.svg"), "utf8")).toContain(
      `d="${LOGO_S_PATH}"`,
    );
  });
});

describe("apple-icon.png", () => {
  it("is 180px square and opaque: iOS rounds it, and shows black through holes", () => {
    const png = readFileSync(join(APP, "apple-icon.png"));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
    // Color type 2: RGB, no alpha channel.
    expect(png[25]).toBe(2);
  });
});
