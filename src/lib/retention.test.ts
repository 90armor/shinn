import { describe, expect, it } from "vitest";
import {
  canRestore,
  DELETED_KEEP_DAYS,
  purgeCutoff,
  restoreUntil,
} from "./retention";

const DELETED = new Date("2026-12-22T10:00:00Z");
const SEVEN_DAYS_LATER = new Date("2026-12-29T10:00:00Z");

describe("retention", () => {
  it("keeps a deleted thing 7 days", () => {
    expect(DELETED_KEEP_DAYS).toBe(7);
    expect(restoreUntil(DELETED)).toEqual(SEVEN_DAYS_LATER);
  });

  it("can restore until the last millisecond before 7 days", () => {
    expect(canRestore(DELETED, DELETED)).toBe(true);
    expect(canRestore(DELETED, new Date(SEVEN_DAYS_LATER.getTime() - 1))).toBe(
      true,
    );
    expect(canRestore(DELETED, SEVEN_DAYS_LATER)).toBe(false);
  });

  it("purges exactly what can no longer be restored", () => {
    // A copy deleted at or before the cutoff is past keeping.
    expect(purgeCutoff(SEVEN_DAYS_LATER)).toEqual(DELETED);
    const justInside = new Date(DELETED.getTime() + 1);
    expect(canRestore(justInside, SEVEN_DAYS_LATER)).toBe(true);
    expect(justInside > purgeCutoff(SEVEN_DAYS_LATER)).toBe(true);
  });
});
