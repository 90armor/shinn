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

  it("group.renamed shows the old and the new name", () => {
    expect(
      describeActivity(
        { kind: "group.renamed", data: { from: "Trip", to: "ပုဂံ ခရီးစဉ်" } },
        "MMK",
      ),
    ).toBe("Renamed the group “Trip” → “ပုဂံ ခရီးစဉ်”");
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

  it("member.renamed shows the old and the new name", () => {
    expect(
      describeActivity(
        { kind: "member.renamed", data: { from: "Aung", to: "အောင်အောင်" } },
        "MMK",
      ),
    ).toBe("Renamed member Aung → အောင်အောင်");
  });

  it("expense.added shows description, amount in the group's currency, payer and count", () => {
    expect(
      describeActivity(
        {
          kind: "expense.added",
          data: {
            description: "Dinner",
            amount: "45500",
            payer: "Bo Bo",
            participantCount: 3,
          },
        },
        "MMK",
      ),
    ).toBe("Added expense “Dinner” MMK 45,500 — paid by Bo Bo, shared by 3");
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
          data: { from: "Bo Bo", to: "Aung", amount: "23667" },
        },
        "MMK",
      ),
    ).toBe("Recorded a payment: Bo Bo paid Aung MMK 23,667");
  });

  it("an unreadable row gets a generic text", () => {
    expect(UNREADABLE_ACTIVITY_TEXT).toBe("A change was recorded");
    expect(describeActivity(null, "MMK")).toBe(UNREADABLE_ACTIVITY_TEXT);
  });
});

describe("describeActivity: expense.updated and expense.deleted", () => {
  const updated = (data: Record<string, unknown>) => ({
    kind: "expense.updated" as const,
    data: {
      description: "Dinner",
      amount: "50000",
      payer: "Bo Bo",
      participantCount: 3,
      before: { description: "Dinner", amount: "45500" },
      ...data,
    },
  });

  it("shows the amount change with an arrow", () => {
    expect(describeActivity(updated({}), "MMK")).toBe(
      "Edited expense “Dinner”: MMK 45,500 → MMK 50,000 — paid by Bo Bo, shared by 3",
    );
  });

  it("shows only the new amount when it did not change", () => {
    expect(
      describeActivity(
        updated({ before: { description: "Dinner", amount: "50000" } }),
        "MMK",
      ),
    ).toBe("Edited expense “Dinner” MMK 50,000 — paid by Bo Bo, shared by 3");
  });

  it("shows a renamed description, and no description as an expense", () => {
    expect(
      describeActivity(
        updated({ before: { description: "Dinnr", amount: "50000" } }),
        "MMK",
      ),
    ).toBe(
      "Edited expense “Dinnr” → “Dinner” MMK 50,000 — paid by Bo Bo, shared by 3",
    );
    expect(
      describeActivity(
        updated({
          description: null,
          before: { description: null, amount: "50000" },
        }),
        "MMK",
      ),
    ).toBe("Edited an expense of MMK 50,000 — paid by Bo Bo, shared by 3");
  });

  it("shows a description added or removed as (no description)", () => {
    expect(
      describeActivity(
        updated({
          description: null,
          before: { description: "Dinner", amount: "50000" },
        }),
        "MMK",
      ),
    ).toBe(
      "Edited expense “Dinner” → (no description) MMK 50,000 — paid by Bo Bo, shared by 3",
    );
    expect(
      describeActivity(
        updated({ before: { description: null, amount: "50000" } }),
        "MMK",
      ),
    ).toBe(
      "Edited expense (no description) → “Dinner” MMK 50,000 — paid by Bo Bo, shared by 3",
    );
  });

  it("shows an amount change on an expense without a description", () => {
    expect(
      describeActivity(
        updated({
          description: null,
          before: { description: null, amount: "45500" },
        }),
        "MMK",
      ),
    ).toBe(
      "Edited an expense: MMK 45,500 → MMK 50,000 — paid by Bo Bo, shared by 3",
    );
  });

  it("expense.deleted shows what was deleted", () => {
    expect(
      describeActivity(
        {
          kind: "expense.deleted",
          data: {
            description: "Dinner",
            amount: "45500",
            payer: "Bo Bo",
            participantCount: 3,
          },
        },
        "MMK",
      ),
    ).toBe("Deleted expense “Dinner” MMK 45,500 — paid by Bo Bo, shared by 3");
    expect(
      describeActivity(
        {
          kind: "expense.deleted",
          data: {
            description: null,
            amount: "1234",
            payer: "Aung",
            participantCount: 1,
          },
        },
        "USD",
      ),
    ).toBe("Deleted an expense of USD 12.34 — paid by Aung, shared by 1");
  });
});

describe("describeActivity: payment.undone", () => {
  it("shows which payment was undone", () => {
    expect(
      describeActivity(
        {
          kind: "payment.undone",
          data: { from: "Bo Bo", to: "Aung", amount: "23667" },
        },
        "MMK",
      ),
    ).toBe("Undid a payment: Bo Bo paid Aung MMK 23,667");
  });
});
