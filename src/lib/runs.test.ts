import { describe, expect, it } from "vitest";
import { groupRuns } from "./runs";

describe("groupRuns", () => {
  it("puts neighbours with the same key in one run, in the given order", () => {
    const items = ["a1", "a2", "b1", "c1", "c2"];
    expect(groupRuns(items, (item) => item[0])).toEqual([
      ["a", ["a1", "a2"]],
      ["b", ["b1"]],
      ["c", ["c1", "c2"]],
    ]);
  });

  it("starts a new run when a key comes back later (runs, not buckets)", () => {
    expect(groupRuns(["a1", "b1", "a2"], (item) => item[0])).toEqual([
      ["a", ["a1"]],
      ["b", ["b1"]],
      ["a", ["a2"]],
    ]);
  });

  it("gives no runs for no items", () => {
    expect(groupRuns([], () => "x")).toEqual([]);
  });
});
