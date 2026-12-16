import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/money";
import type { Expense } from "./service";
import {
  ADD_MEMBER_FIRST_TEXT,
  ExpensesSection,
  type ExpensesSectionProps,
} from "./ExpensesSection";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };

const DINNER: Expense = {
  id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f",
  description: "Dinner",
  date: "2026-12-05",
  amount: { amount: 1234n, currency: "MMK" },
  payer: AUNG,
  participants: [AUNG, BO_BO],
  split: { mode: "equal", participantIds: [AUNG.id, BO_BO.id] },
};
const NO_DESCRIPTION: Expense = {
  id: "4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a",
  description: null,
  date: "2026-01-09",
  amount: { amount: 5n, currency: "MMK" },
  payer: BO_BO,
  participants: [BO_BO],
  split: { mode: "equal", participantIds: [BO_BO.id] },
};

// Server-render to an HTML string: runs in the node test environment, no jsdom.
function render(props: Partial<ExpensesSectionProps> = {}): string {
  return renderToStaticMarkup(
    createElement(ExpensesSection, {
      groupId: GROUP_ID,
      currency: "MMK",
      members: [AUNG, BO_BO],
      expenses: [],
      ...props,
    }),
  );
}

const OPENER = /<button type="button"[^>]*>Add expense<\/button>/;

/** The expense list's items (each holds its Edit Modal, so they are long). */
function listItems(html: string): string[] {
  const list = html.match(/<ul[\s\S]*<\/ul>/)?.[0] ?? "";
  return list.split(/(?=<li[ >])/).filter((part) => part.startsWith("<li"));
}

describe("ExpensesSection", () => {
  it("has no heading (its tab names it) and never an Add expense button (the page has one, above the tabs)", () => {
    for (const expenses of [[], [DINNER]]) {
      const html = render({ expenses });
      expect(html.replace(/<dialog[\s\S]*?<\/dialog>/g, "")).not.toContain(
        "<h2",
      );
      expect(html).not.toMatch(OPENER);
    }
  });

  it("with no members: shows the add-a-member text", () => {
    const html = render({ members: [] });
    expect(ADD_MEMBER_FIRST_TEXT).toBe(
      "Add a member in Members before adding an expense.",
    );
    expect(html).toContain(ADD_MEMBER_FIRST_TEXT);
    expect(html).not.toContain("<dialog");
    expect(html).not.toContain("No expenses yet.");
  });

  it("with members but no expenses: shows the empty text", () => {
    const html = render();
    expect(html).toContain("No expenses yet.");
    expect(html).not.toContain("<table");
    expect(html).not.toContain(ADD_MEMBER_FIRST_TEXT);
  });

  it("with expenses: shows a list, newest first", () => {
    const html = render({ expenses: [DINNER, NO_DESCRIPTION] });
    expect(html).not.toContain("No expenses yet.");
    // One layout for every width: a list, not a table (phones: no sideways scroll).
    expect(html).not.toContain("<table");
    expect(html).toContain("Newest first");
    const items = listItems(html);
    expect(items).toHaveLength(2);
    // Same order as given (the service returns newest first).
    expect(items[0]).toContain(">Dinner<");
    expect(items[1]).toContain(">No description<");
  });

  it("shows each expense's date, amount and who paid and shared it, in words", () => {
    const [dinner, noDescription] = listItems(
      render({ expenses: [DINNER, NO_DESCRIPTION] }),
    );
    expect(dinner).toContain(formatMoney(DINNER.amount));
    expect(dinner).toContain(
      '<time dateTime="2026-12-05">5 Dec 2026</time> · Paid by Aung · Shared by Aung, Bo Bo<',
    );
    expect(noDescription).toContain(formatMoney(NO_DESCRIPTION.amount));
    expect(noDescription).toContain(
      '<time dateTime="2026-01-09">9 Jan 2026</time> · Paid by Bo Bo · Shared by Bo Bo<',
    );
  });

  it("shows each person's part of an exact or shares expense", () => {
    const [exact, shares] = listItems(
      render({
        expenses: [
          {
            ...DINNER,
            split: {
              mode: "exact",
              parts: [
                { participantId: AUNG.id, value: 834n },
                { participantId: BO_BO.id, value: 400n },
              ],
            },
          },
          {
            ...DINNER,
            id: NO_DESCRIPTION.id,
            split: {
              mode: "shares",
              parts: [
                { participantId: AUNG.id, value: 2n },
                { participantId: BO_BO.id, value: 1n },
              ],
            },
          },
        ],
      }),
    );
    expect(exact).toContain(
      " · Paid by Aung · Shared by Aung MMK 834, Bo Bo MMK 400<",
    );
    expect(shares).toContain(
      " · Paid by Aung · Shared by Aung (2 shares), Bo Bo (1 share)<",
    );
  });

  it("shows an exact person's note between their name and amount (name · note · amount)", () => {
    const [item] = listItems(
      render({
        expenses: [
          {
            ...DINNER,
            split: {
              mode: "exact",
              parts: [
                { participantId: AUNG.id, value: 834n, note: "Latte" },
                { participantId: BO_BO.id, value: 400n, note: null },
              ],
            },
          },
        ],
      }),
    );
    expect(item).toContain(
      " · Paid by Aung · Shared by Aung · Latte · MMK 834, Bo Bo MMK 400<",
    );
  });

  it("escapes a note's HTML", () => {
    const [item] = listItems(
      render({
        expenses: [
          {
            ...DINNER,
            split: {
              mode: "exact",
              parts: [
                { participantId: AUNG.id, value: 834n, note: "<b>Tea</b>" },
                { participantId: BO_BO.id, value: 400n },
              ],
            },
          },
        ],
      }),
    );
    expect(item).toContain("Aung · &lt;b&gt;Tea&lt;/b&gt; · MMK 834");
  });

  // 100 characters with no spaces (a description, or a name saved before the
  // 40/60 limits) must wrap inside the card, and the amount must stay on one
  // line next to it. Class check only: the real layout is measured in a
  // browser (PR live check).
  it("wraps long text and keeps the amount on one line, with no scroll box", () => {
    const LONG = "x".repeat(100);
    const html = render({
      expenses: [
        {
          ...DINNER,
          description: LONG,
          payer: { ...AUNG, name: LONG },
          participants: [{ ...AUNG, name: LONG }, BO_BO],
        },
      ],
    });
    const [item] = listItems(html);
    expect(item).toMatch(
      new RegExp(`<span class="min-w-0 break-words">${LONG}</span>`),
    );
    expect(item).toMatch(
      new RegExp(
        `<p class="(?=[^"]*\\bmin-w-0\\b)(?=[^"]*\\bbreak-words\\b)[^"]*"><time [^>]*>5 Dec 2026</time> · Paid by ${LONG} · Shared by ${LONG}, Bo Bo</p>`,
      ),
    );
    expect(item).toMatch(
      /<span class="[^"]*whitespace-nowrap[^"]*">MMK 1,234<\/span>/,
    );
    expect(html).not.toContain("overflow-x-auto");
  });

  // Measured in a browser: centring the amount in a 44px box put it 11px
  // below a description that wraps (the opener is then taller than 44px and
  // its text starts at the top). Baseline alignment follows the first line.
  it("lines the amount up with the description's first line (baseline)", () => {
    const [item] = listItems(render({ expenses: [DINNER] }));
    expect(item).toMatch(
      /<div class="(?=[^"]*\bitems-baseline\b)[^"]*"><div class="[^"]*flex-1/,
    );
  });

  // Measured in a browser: without flex-1, the opener's wrapper shrank to its
  // min-content width and short descriptions ("No description") wrapped at
  // 1280px with plenty of room (the button's max-w-full had no definite width).
  it("lets the description take the free width next to the amount", () => {
    const [item] = listItems(render({ expenses: [DINNER] }));
    expect(item).toMatch(
      /<div class="(?=[^"]*\bflex-1\b)(?=[^"]*\bmin-w-0\b)[^"]*"><button/,
    );
  });

  it("makes each item's description the button that opens its Edit expense Modal", () => {
    const html = render({ expenses: [DINNER, NO_DESCRIPTION] });
    const [dinner, noDescription] = listItems(html);
    expect(dinner).toContain(
      `aria-label="Edit expense: Dinner, ${formatMoney(DINNER.amount)}"`,
    );
    expect(noDescription).toContain(
      `aria-label="Edit expense: No description, ${formatMoney(NO_DESCRIPTION.amount)}"`,
    );
    // One Edit Modal per item, each tied to its own expense id.
    expect(dinner).toContain(
      `<input type="hidden" name="expenseId" value="${DINNER.id}"/>`,
    );
    expect(noDescription).toContain(
      `<input type="hidden" name="expenseId" value="${NO_DESCRIPTION.id}"/>`,
    );
  });
});
