import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AddExpenseForm } from "./AddExpenseForm";
import { ExpenseItem } from "./ExpenseItem";
import type { Expense } from "./service";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const DINNER: Expense = {
  id: "4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a",
  description: "Dinner",
  date: "2026-12-05",
  amount: { amount: 1234n, currency: "MMK" },
  payer: AUNG,
  participants: [AUNG],
  split: { mode: "equal", participantIds: [AUNG.id] },
};

/** What each dialog of the server render holds, in page order. */
function dialogContents(element: ReactElement): string[] {
  const html = renderToStaticMarkup(element);
  return [...html.matchAll(/<dialog[^>]*>([\s\S]*?)<\/dialog>/g)].map(
    (match) => match[1],
  );
}

// The page's size: these dialogs grow with the group's expenses, so they are
// empty until opened (docs/decisions/forms-and-pages.md › List dialogs are
// empty until opened).
describe("closed expense dialogs", () => {
  it("an Expenses row's dialog is empty", () => {
    expect(
      dialogContents(
        createElement(ExpenseItem, {
          groupId: GROUP_ID,
          currency: "MMK",
          members: [AUNG],
          expense: DINNER,
        }),
      ),
    ).toEqual([""]);
  });

  it("the Repeat… dialog is empty; Add expense keeps its form", () => {
    const contents = dialogContents(
      createElement(AddExpenseForm, {
        groupId: GROUP_ID,
        currency: "MMK",
        members: [AUNG],
        repeatFrom: [DINNER],
      }),
    );
    expect(contents).toHaveLength(2);
    expect(contents[0]).toBe("");
    expect(contents[1]).toContain("<form");
  });
});
