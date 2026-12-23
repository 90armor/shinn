import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Expense } from "@/features/expense/service";
import { MemberDetail, type MemberDetailProps } from "./MemberDetail";

const SU = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Su" };
const AUNG = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Aung" };
const mmk = (amount: bigint) => ({ amount, currency: "MMK" as const });

const HOTEL: Expense = {
  id: "hotel",
  description: "Hotel",
  date: "2020-12-19",
  amount: mmk(60000n),
  payer: AUNG,
  participants: [SU, AUNG],
  split: { mode: "equal", participantIds: [SU.id, AUNG.id] },
};
const LUNCH: Expense = {
  ...HOTEL,
  id: "lunch",
  description: null,
  amount: mmk(10000n),
  payer: SU,
};
const PAYMENT = {
  id: "payment",
  fromId: SU.id,
  toId: AUNG.id,
  amount: mmk(5000n),
  createdAt: new Date("2020-12-20T00:00:00Z"),
};

// Su: paid 10,000, share 35,000, made 5,000 = owes 20,000.
const BASE: MemberDetailProps = {
  memberId: SU.id,
  net: mmk(-20000n),
  expenses: [LUNCH, HOTEL],
  settlements: [PAYMENT],
  transfers: [{ from: SU, to: AUNG, amount: mmk(20000n) }],
};

/** The visible text, one space between elements. */
function render(props: Partial<MemberDetailProps> = {}): string {
  return renderToStaticMarkup(
    createElement(MemberDetail, { ...BASE, ...props }),
  )
    .replace(/<li[^>]*hidden=""[\s\S]*?<\/li>/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ");
}

describe("MemberDetail", () => {
  it("a member who owes: the amount, whom they pay, the sum and each own share", () => {
    const text = render();
    expect(text).toMatch(/^ owes 20,000 MMK Pays Aung 20,000 MMK /);
    expect(text).toContain(
      "How it adds up Paid for expenses + 10,000 Own share − 35,000 Payments made + 5,000 Owes 20,000 MMK",
    );
    expect(text).not.toContain("Payments received");
    expect(text).toContain("In 2 of 2 expenses Own share");
    // No year: the server render does not know today (formatDay's own test).
    expect(text).toContain(
      "No description Sat 19 Dec · paid 10,000 MMK 5,000 MMK",
    );
    expect(text).toContain("Hotel Sat 19 Dec · Aung paid 30,000 MMK");
  });

  it("a member who gets back: who pays them, and payments received", () => {
    const text = render({ memberId: AUNG.id, net: mmk(20000n) });
    expect(text).toMatch(/^ gets back 20,000 MMK Su pays 20,000 MMK /);
    expect(text).toContain(
      "Paid for expenses + 60,000 Own share − 35,000 Payments received − 5,000 Gets back 20,000 MMK",
    );
    expect(text).not.toContain("Payments made");
  });

  it("settled up and in no expense: zeros without a sign, and says so", () => {
    const text = render({ memberId: "nobody", net: mmk(0n) });
    expect(text).toMatch(/^ settled up How it adds up/);
    expect(text).toContain(
      "Paid for expenses 0 Own share 0 Settled up 0 MMK Not in any expense yet.",
    );
    expect(text).not.toContain("pays");
  });

  it("the action sits under the payment chips, before the sum", () => {
    expect(render({ action: "This is me" })).toMatch(
      /^ owes 20,000 MMK Pays Aung 20,000 MMK This is me How it adds up/,
    );
  });

  it("a group with a payment and no expenses: no expenses part", () => {
    const text = render({ expenses: [], net: mmk(5000n), transfers: [] });
    expect(text).toContain("Payments made + 5,000 Gets back 5,000 MMK");
    expect(text).not.toMatch(/In \d|Not in any/);
  });

  it("one expense in the group: In 1 of 1 expense", () => {
    expect(render({ expenses: [HOTEL] })).toContain("In 1 of 1 expense Own");
  });

  // Class check only: it proves the classes are rendered, not the layout.
  it("a long or Burmese name wraps inside its chip and its row", () => {
    for (const name of ["W".repeat(40), "ကျော်ကျော်"]) {
      const friend = { ...AUNG, name };
      const html = renderToStaticMarkup(
        createElement(MemberDetail, {
          ...BASE,
          expenses: [{ ...HOTEL, payer: friend }],
          transfers: [{ from: SU, to: friend, amount: mmk(20000n) }],
        }),
      );
      const classOf = (text: string) =>
        html.match(new RegExp(`class="([^"]*)">${text}`))?.[1] ?? "";
      expect(classOf(`Pays ${name}`)).toMatch(/max-w-full.*break-words/);
      expect(classOf(`Sat 19 Dec · ${name} paid`)).toMatch(/break-words/);
    }
  });

  it("5 or more expenses: the first 3 and Show all", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        ...HOTEL,
        id: `e${i}`,
        description: `Item${i}.`,
      }));
    expect(render({ expenses: many(4) })).toContain("Item3.");
    const text = render({ expenses: many(5) });
    expect(text).toContain("Item2.");
    expect(text).not.toContain("Item3.");
    expect(text).toContain("Show all 5");
  });

  it("5 or more payments: the first 3 and how many more", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        from: { id: `m${i}`, name: `Friend${i}` },
        to: AUNG,
        amount: mmk(1000n),
      }));
    const four = render({ memberId: AUNG.id, transfers: many(4) });
    expect(four).toContain("Friend3 pays");
    expect(four).not.toContain("more");
    const five = render({ memberId: AUNG.id, transfers: many(5) });
    expect(five).toContain("Friend2 pays 1,000 MMK and 2 more");
    expect(five).not.toContain("Friend3");
  });
});
