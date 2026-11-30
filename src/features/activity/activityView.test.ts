import { describe, expect, it } from "vitest";
import { describeActivity, UNREADABLE_ACTIVITY_TEXT } from "./activityView";

describe("describeActivity", () => {
  it("group.created names the group", () => {
    expect(
      describeActivity(
        { kind: "group.created", data: { name: "ပုဂံ ခရီးစဉ်" } },
        "MMK",
      ),
    ).toBe("Created the group “ပုဂံ ခရီးစဉ်”");
  });

  it("member.added and member.removed name the member", () => {
    expect(
      describeActivity(
        { kind: "member.added", data: { name: "အောင်အောင်" } },
        "MMK",
      ),
    ).toBe("Added member အောင်အောင်");
    expect(
      describeActivity(
        { kind: "member.removed", data: { name: "Bo Bo" } },
        "MMK",
      ),
    ).toBe("Removed member Bo Bo");
  });

  it("expense.added shows description, amount in the group's currency, payer and count", () => {
    expect(
      describeActivity(
        {
          kind: "expense.added",
          data: {
            description: "Dinner",
            amount: "4550000",
            payer: "Bo Bo",
            participantCount: 3,
          },
        },
        "MMK",
      ),
    ).toBe("Added expense “Dinner” MMK 45,500.00 — paid by Bo Bo, shared by 3");
  });

  it("expense.added without a description, shared by one member", () => {
    expect(
      describeActivity(
        {
          kind: "expense.added",
          data: {
            description: null,
            amount: "1234",
            payer: "Aung",
            participantCount: 1,
          },
        },
        "USD",
      ),
    ).toBe("Added an expense of USD 12.34 — paid by Aung, shared by 1");
  });

  it("payment.recorded shows who paid whom and how much", () => {
    expect(
      describeActivity(
        {
          kind: "payment.recorded",
          data: { from: "Bo Bo", to: "Aung", amount: "2366667" },
        },
        "MMK",
      ),
    ).toBe("Recorded a payment: Bo Bo paid Aung MMK 23,666.67");
  });

  it("an unreadable row gets a generic text", () => {
    expect(UNREADABLE_ACTIVITY_TEXT).toBe("A change was recorded");
    expect(describeActivity(null, "MMK")).toBe(UNREADABLE_ACTIVITY_TEXT);
  });
});
