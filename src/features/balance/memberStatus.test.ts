import { describe, expect, it } from "vitest";
import type { Money } from "@/lib/money";
import { memberStatus } from "./memberStatus";

const usd = (amount: bigint): Money => ({ amount, currency: "USD" });
const MINUS = "−";

describe("memberStatus", () => {
  it("is owed: + sign and the owed colour", () => {
    const status = memberStatus(usd(6667n));
    expect(status.text).toBe("is owed +USD 66.67");
    expect(status.className.split(" ")).toContain("text-owed");
    expect(status.className.split(" ")).not.toContain("text-owe");
  });

  it("owes: U+2212 minus (never a hyphen) and the owe colour", () => {
    const status = memberStatus(usd(-3334n));
    expect(status.text).toBe(`owes ${MINUS}USD 33.34`);
    expect(status.text).not.toContain("-");
    expect(status.className.split(" ")).toContain("text-owe");
    expect(status.className.split(" ")).not.toContain("text-owed");
  });

  it("settled up: muted, no sign, no money colour", () => {
    const status = memberStatus(usd(0n));
    expect(status.text).toBe("settled up USD 0.00");
    expect(status.className.split(" ")).toEqual(["text-muted"]);
  });
});
