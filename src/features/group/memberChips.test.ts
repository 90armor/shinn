import { describe, expect, it } from "vitest";
import { addChip } from "./memberChips";

describe("addChip", () => {
  it("adds the trimmed name and clears the box", () => {
    expect(addChip(["Aung"], "  Su ")).toEqual({
      chips: ["Aung", "Su"],
      draft: "",
      note: "",
    });
  });

  it("does nothing for a blank box", () => {
    expect(addChip(["Aung"], "   ")).toEqual({
      chips: ["Aung"],
      draft: "   ",
      note: "",
    });
  });

  it("refuses the same name by member key (case, spaces) and keeps the box", () => {
    expect(addChip(["Su Su"], " su  su ")).toEqual({
      chips: ["Su Su"],
      draft: " su  su ",
      note: "“su  su” is already added",
    });
  });

  it("does not change the chips it was given", () => {
    const chips = ["Aung"];
    addChip(chips, "Su");
    expect(chips).toEqual(["Aung"]);
  });
});
