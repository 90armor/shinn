import { describe, expect, it } from "vitest";
import { fieldInputClassName } from "./Input";

describe("fieldInputClassName", () => {
  it("is the borderless field look: 44px, soft fill, focus ring, forced-colors edge", () => {
    const classes = fieldInputClassName().split(" ");
    for (const name of [
      "min-h-11",
      "bg-field",
      "focus-visible:bg-surface",
      "focus-visible:outline-focus",
      "forced-colors:border",
    ]) {
      expect(classes).toContain(name);
    }
    expect(classes).not.toContain("inset-ring-danger");
  });

  it("adds the error ring inside the field only with an error", () => {
    expect(fieldInputClassName(true).split(" ")).toContain("inset-ring-danger");
    expect(fieldInputClassName(false).split(" ")).not.toContain(
      "inset-ring-danger",
    );
  });

  it("is text-base by default and big semibold numbers when large", () => {
    expect(fieldInputClassName().split(" ")).toContain("text-base");
    const large = fieldInputClassName(false, true).split(" ");
    expect(large).toEqual(
      expect.arrayContaining(["text-xl", "font-semibold", "tabular-nums"]),
    );
    expect(large).not.toContain("text-base");
  });

  // An <input> clips its text at the line's height: at text-base's own 24px
  // the tails of Burmese letters were cut ("ညစာ", "မြို့").
  it("gives the text a 36px line, tall enough for Burmese", () => {
    expect(fieldInputClassName().split(" ")).toContain("leading-9");
    expect(fieldInputClassName(false, true).split(" ")).toContain("leading-9");
  });

  // An empty large field must not look filled: its placeholder is normal
  // weight (UI review item 12, 2026-12-21), muted like every placeholder.
  it("keeps a large field's placeholder normal weight", () => {
    expect(fieldInputClassName(false, true).split(" ")).toContain(
      "placeholder:font-normal",
    );
  });
});
