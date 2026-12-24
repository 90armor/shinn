import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ModalProps } from "@/components/Modal";
import type { Expense } from "./service";
import {
  ADD_MEMBER_FIRST_TEXT,
  ExpensesSection,
  type ExpensesSectionProps,
} from "./ExpensesSection";

// These tests read what a dialog holds, but node can't press the button that
// first opens it, so the Modal here is not lazy: it has its content while
// closed. That it is empty until then: closedDialogs.test.ts.
vi.mock("@/components/Modal", async (importOriginal) => {
  const { Modal } = await importOriginal<typeof import("@/components/Modal")>();
  return {
    Modal: (props: ModalProps) =>
      createElement(Modal, { ...props, lazy: false }),
  };
});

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

/**
 * The expense rows, across every day's list: each `<li>` without a class
 * (the detail view's person rows inside each Modal, filled here by the mock
 * above, have one). Each holds its Modal, so they are long.
 */
function listItems(html: string): string[] {
  return html.split(/(?=<li>)/).filter((part) => part.startsWith("<li>"));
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

  it("with expenses: a list under date headings, newest first, no date on the rows", () => {
    const LUNCH: Expense = {
      ...DINNER,
      id: "5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8a9b",
      description: "Lunch",
    };
    const html = render({ expenses: [DINNER, LUNCH, NO_DESCRIPTION] });
    expect(html).not.toContain("No expenses yet.");
    // One layout for every width: a list, not a table (phones: no sideways scroll).
    expect(html).not.toContain("<table");
    expect(html).not.toContain("Newest first");
    // One heading per day, in the given (newest first) order; the server
    // render has no today, so no "Today" yet (the browser adds it).
    // (The rows' Modals, filled here by the mock above, hold "Who owes what" h3s too.)
    const headings = [...html.matchAll(/<h3[^>]*>(<time[\s\S]*?)<\/h3>/g)].map(
      (m) => m[1],
    );
    expect(headings).toEqual([
      '<time dateTime="2026-12-05">Sat 5 Dec</time>',
      '<time dateTime="2026-01-09">Fri 9 Jan</time>',
    ]);
    const items = listItems(html);
    expect(items).toHaveLength(3);
    expect(items[0]).toContain(">Dinner<");
    expect(items[1]).toContain(">Lunch<");
    expect(items[2]).toContain(">No description<");
    // Dinner and Lunch share the first day's section.
    const days = html
      .split(/(?=<section class="flex flex-col gap-1">)/)
      .slice(1);
    expect(days).toHaveLength(2);
    expect(listItems(days[0])).toHaveLength(2);
    expect(days[0]).toContain(">Lunch<");
    expect(days[0]).not.toContain(">No description<");
    for (const item of items) {
      expect(item.match(/<button[\s\S]*?<\/button>/)?.[0]).not.toContain(
        "<time",
      );
    }
  });

  it("gives each row its own Modal, about its own expense", () => {
    const [dinner, noDescription] = listItems(
      render({ expenses: [DINNER, NO_DESCRIPTION] }),
    );
    const text = (html: string) => html.replace(/<[^>]*>/g, "");
    expect(text(dinner)).toContain("Paid by Aung · split 2 ways");
    expect(dinner).toMatch(/<h2[^>]*>Dinner<\/h2>/);
    expect(text(noDescription)).toContain("Paid by Bo Bo · for Bo Bo");
    expect(noDescription).toMatch(/<h2[^>]*>No description<\/h2>/);
  });
});

describe("ExpensesSection: deleted expenses", () => {
  it("lists them at the end, after the expenses", () => {
    const html = render({
      expenses: [DINNER],
      deleted: {
        expenses: [
          {
            id: "5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8a9b",
            description: "Lunch",
            amount: { amount: 6000n, currency: "MMK" },
            deletedAt: new Date("2026-12-22T08:00:00Z"),
          },
        ],
        now: new Date("2026-12-22T10:00:00Z"),
      },
    });
    expect(html.indexOf("Dinner")).toBeLessThan(html.indexOf("Restore: Lunch"));
  });

  it("shows them under No expenses yet too", () => {
    const html = render({
      expenses: [],
      deleted: {
        expenses: [
          {
            id: "5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8a9b",
            description: "Lunch",
            amount: { amount: 6000n, currency: "MMK" },
            deletedAt: new Date("2026-12-22T08:00:00Z"),
          },
        ],
        now: new Date("2026-12-22T10:00:00Z"),
      },
    });
    expect(html).toContain("No expenses yet.");
    expect(html).toContain("Restore: Lunch");
  });
});
