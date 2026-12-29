import { describe, expect, it } from "vitest";
import type { Money } from "@/lib/money";
import { memberStatus, youWords } from "./memberStatus";

const usd = (amount: bigint): Money => ({ amount, currency: "USD" });

describe("memberStatus", () => {
  it("gets back: the net as a positive amount and the owed colour", () => {
    const status = memberStatus(usd(6667n));
    expect(status.label).toBe("gets back");
    expect(status.amount).toEqual(usd(6667n));
    expect(status.className.split(" ")).toContain("text-owed");
    expect(status.className.split(" ")).not.toContain("text-owe");
    expect(status.tone).toBe("owed");
  });

  it("owes: the debt as a positive amount (no sign) and the owe colour", () => {
    const status = memberStatus(usd(-3334n));
    expect(status.label).toBe("owes");
    expect(status.amount).toEqual(usd(3334n));
    expect(status.className.split(" ")).toContain("text-owe");
    expect(status.className.split(" ")).not.toContain("text-owed");
    expect(status.tone).toBe("owe");
  });

  it("settled up: no amount, muted, no money colour", () => {
    const status = memberStatus(usd(0n));
    expect(status.label).toBe("settled up");
    expect(status.amount).toBeNull();
    expect(status.className.split(" ")).toEqual(["text-muted"]);
    expect(status.tone).toBe("neutral");
  });
});

describe("youWords", () => {
  it("says each status to the member", () => {
    expect(youWords("owes")).toBe("You owe");
    expect(youWords("gets back")).toBe("You get back");
    expect(youWords("settled up")).toBe("You're settled up");
  });
});
