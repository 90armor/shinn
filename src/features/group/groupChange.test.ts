import { describe, expect, it } from "vitest";
import { appError } from "@/lib/appError";
import { fail, ok } from "@/lib/result";
import { groupChanged } from "./groupChange";

const ID = "3f2b8c1e-6a4d-4e9b-9c57-0d1a2b3c4d5e";
const SHOWN = "2026-12-21T10:00:00.000Z";

describe("groupChanged", () => {
  it("is false while the group's last change is the one shown", () => {
    expect(groupChanged(ok({ [ID]: new Date(SHOWN) }), ID, SHOWN)).toBe(false);
  });

  it("is true when the last change is another one, even 1 ms later", () => {
    const later = new Date("2026-12-21T10:00:00.001Z");
    expect(groupChanged(ok({ [ID]: later }), ID, SHOWN)).toBe(true);
  });

  it("is true when the group is gone (deleted)", () => {
    expect(groupChanged(ok({}), ID, SHOWN)).toBe(true);
  });

  it("is false when the lookup failed, so an error never re-renders the page", () => {
    const failed = fail(appError("UNEXPECTED", "Something went wrong"));
    expect(groupChanged(failed, ID, SHOWN)).toBe(false);
  });
});
