import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NO_DESCRIPTION_TEXT, RepeatList } from "./RepeatList";
import type { Expense } from "./service";

const AUNG = { id: "m-1", name: "Aung" };

const COFFEE: Expense = {
  id: "e-1",
  description: "Coffee",
  date: "2026-12-15",
  amount: { amount: 1250n, currency: "USD" },
  payer: AUNG,
  participants: [AUNG],
  split: { mode: "equal", participantIds: [AUNG.id] },
};

const render = (choices: readonly Expense[]): string =>
  renderToStaticMarkup(
    createElement(RepeatList, { choices, onPick: () => {} }),
  );

describe("RepeatList", () => {
  it("is one button per choice: description, who paid and when, amount", () => {
    const html = render([COFFEE, { ...COFFEE, id: "e-2", description: "Tea" }]);
    const buttons = html.match(/<button type="button"[\s\S]*?<\/button>/g);
    expect(buttons).toHaveLength(2);
    const text = buttons![0].replace(/<\/?(?:span|svg|path)[^>]*>/g, "");
    expect(text).toContain("Coffee");
    expect(text).toContain("Aung paid · 15 Dec 2026");
    expect(text).toContain("12.50 USD");
  });

  it("names an expense with no description", () => {
    expect(render([{ ...COFFEE, description: null }])).toContain(
      `>${NO_DESCRIPTION_TEXT}<`,
    );
  });

  // As the Expenses list's rows, so a row looks like something to press.
  it("ends each row with a chevron and shows the pointer", () => {
    const html = render([COFFEE]);
    expect(html).toMatch(/<button[^>]*class="[^"]*\bcursor-pointer\b/);
    expect(html).toMatch(
      /12\.50 .*<svg aria-hidden="true"(?:(?!<\/svg>).)*<\/svg><\/span><\/button>/,
    );
  });

  it("keeps a tap target of at least 44px per row", () => {
    expect(render([COFFEE])).toMatch(/<button[^>]*min-h-14/);
  });
});
