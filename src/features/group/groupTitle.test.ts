import { describe, expect, it } from "vitest";
import { appError } from "@/lib/appError";
import { fail, ok } from "@/lib/result";
import { groupTitle } from "./groupTitle";

const GROUP = {
  id: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b",
  name: "Trip to Bagan",
  currency: "MMK",
} as const;

// The tab title for /groups/[id]; the layout's template adds " · Shinn".
describe("groupTitle", () => {
  it("is the group name", () => {
    expect(groupTitle(ok(GROUP))).toBe("Trip to Bagan");
  });

  it.each(["VALIDATION", "NOT_FOUND"] as const)(
    "is 'Group not found' for %s (the page shows the 404)",
    (code) => {
      expect(groupTitle(fail(appError(code, "Group not found")))).toBe(
        "Group not found",
      );
    },
  );

  it("is 'Deleted group' for one that can be restored", () => {
    const notFound = fail(appError("NOT_FOUND", "Group not found"));
    expect(groupTitle(notFound, true)).toBe("Deleted group");
  });

  it("is a plain 'Group' when loading failed (the page shows the error page)", () => {
    expect(
      groupTitle(fail(appError("UNEXPECTED", "Something went wrong."))),
    ).toBe("Group");
  });
});
