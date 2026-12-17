import { afterEach, describe, expect, it, vi } from "vitest";
import { initials } from "./initials";

describe("initials", () => {
  it("takes the first letter of the first and last words", () => {
    expect(initials("Daw Mya")).toBe("DM");
    expect(initials("Bo Bo")).toBe("BB");
    expect(initials("U Aung Min")).toBe("UM");
  });

  it("takes the first two letters of a one-word name", () => {
    expect(initials("Aung")).toBe("AU");
    expect(initials("Su")).toBe("SU");
    expect(initials("A")).toBe("A");
  });

  it("upper-cases and ignores extra spaces", () => {
    expect(initials("  min   thu ")).toBe("MT");
  });

  it("keeps a Myanmar grapheme whole", () => {
    // "ကို" is 3 code units but 1 visible character.
    expect(initials("ကိုကို")).toBe("ကိုကို");
    expect(initials("ကို မင်း")).toBe("ကိုမ");
  });

  it("is empty for a blank name", () => {
    expect(initials("   ")).toBe("");
  });

  describe("without Intl.Segmenter (Firefox < 125)", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.resetModules();
    });

    it("falls back to code points", async () => {
      vi.stubGlobal("Intl", { ...Intl, Segmenter: undefined });
      // A fresh module: the segmenter is created once, on first use.
      vi.resetModules();
      const { initials: fallback } = await import("./initials");
      expect(fallback("Daw Mya")).toBe("DM");
      expect(fallback("Aung")).toBe("AU");
      // "ကို" is split into code points: only its first two remain.
      expect(fallback("ကိုကို")).toBe("ကိ");
    });
  });
});
