import { describe, expect, it } from "vitest";
import { groupSummaryLine, showGetStarted } from "./groupSummary";

describe("groupSummaryLine", () => {
  it("names the currency and counts members", () => {
    expect(groupSummaryLine("MMK", 4)).toBe("MMK · 4 members");
    expect(groupSummaryLine("USD", 2)).toBe("USD · 2 members");
    expect(groupSummaryLine("KHR", 100)).toBe("KHR · 100 members");
  });

  it("uses the singular for one member and the plural for none", () => {
    expect(groupSummaryLine("MMK", 1)).toBe("MMK · 1 member");
    expect(groupSummaryLine("MMK", 0)).toBe("MMK · 0 members");
  });

  it("adds the total spent, formatted for the currency", () => {
    expect(
      groupSummaryLine("MMK", 4, { amount: 188000n, currency: "MMK" }),
    ).toBe("MMK · 4 members · 188,000 spent");
    expect(groupSummaryLine("USD", 2, { amount: 1250n, currency: "USD" })).toBe(
      "USD · 2 members · 12.50 spent",
    );
  });

  it("leaves out the total when nothing is spent yet", () => {
    expect(groupSummaryLine("MMK", 3, { amount: 0n, currency: "MMK" })).toBe(
      "MMK · 3 members",
    );
  });
});

describe("showGetStarted", () => {
  it("is true only when there are no expenses and no payments", () => {
    expect(showGetStarted({ expenses: [], settlements: [] })).toBe(true);
  });

  it("is false once there is an expense", () => {
    expect(showGetStarted({ expenses: [{}], settlements: [] })).toBe(false);
  });

  it("is false when payments are left after every expense was deleted", () => {
    expect(showGetStarted({ expenses: [], settlements: [{}] })).toBe(false);
  });

  it("is false with both", () => {
    expect(showGetStarted({ expenses: [{}], settlements: [{}] })).toBe(false);
  });
});
