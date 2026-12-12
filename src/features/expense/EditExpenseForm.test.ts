import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EditExpenseForm, type EditExpenseFormProps } from "./EditExpenseForm";
import type { Expense } from "./service";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };
const CHIT = { id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f", name: "Chit" };

const DINNER: Expense = {
  id: "4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a",
  description: "Dinner",
  date: "2026-12-05",
  amount: { amount: 1234n, currency: "MMK" },
  payer: BO_BO,
  participants: [AUNG, BO_BO],
  split: { mode: "equal", participantIds: [AUNG.id, BO_BO.id] },
};

// Server-render to an HTML string: only the first render (Modal closed, edit
// view) is visible here; opening, the delete view and focus are browser
// behaviour (E2E).
function render(props: Partial<EditExpenseFormProps> = {}): string {
  return renderToStaticMarkup(
    createElement(EditExpenseForm, {
      groupId: GROUP_ID,
      currency: "MMK",
      members: [AUNG, BO_BO, CHIT],
      expense: DINNER,
      ...props,
    }),
  );
}

function tag(html: string, pattern: RegExp): string {
  return html.match(pattern)?.[0] ?? "";
}

describe("EditExpenseForm", () => {
  it("opens from a button showing the description, named with the amount", () => {
    const html = render();
    expect(html).toMatch(
      /<button type="button"[^>]*aria-label="Edit expense: Dinner, MMK 1,234"[^>]*>[\s\S]*?Dinner[\s\S]*?<\/button>/,
    );
  });

  // A 100-character description with no spaces must wrap: bare text in the
  // flex button can't shrink below its longest word, so it is its own element.
  it("puts the description in its own wrapping element inside the opener", () => {
    const html = render();
    expect(html).toMatch(
      /<button type="button" class="[^"]*max-w-full[^"]*"[^>]*aria-label="Edit expense: Dinner[^"]*"[^>]*><span class="min-w-0 break-words">Dinner<\/span><\/button>/,
    );
  });

  it("names an expense without a description by its visible text and amount", () => {
    const html = render({ expense: { ...DINNER, description: null } });
    expect(html).toContain(
      'aria-label="Edit expense: No description, MMK 1,234"',
    );
    expect(html).toMatch(
      /<button[^>]*>[\s\S]*?No description[\s\S]*?<\/button>/,
    );
  });

  it("starts the form from the expense (plain decimal amount, date, payer, participants)", () => {
    const html = render();
    // The DatePicker posts the saved day and shows it on its button.
    expect(html).toContain(
      '<input type="hidden" name="date" value="2026-12-05"/>',
    );
    expect(html).toMatch(/<button[^>]*>[\s\S]*?5 Dec 2026/);
    expect(tag(html, /<input[^>]*name="amount"[^>]*>/)).toContain(
      'value="1234"',
    );
    expect(tag(html, /<input[^>]*name="description"[^>]*>/)).toContain(
      'value="Dinner"',
    );
    expect(
      tag(
        html,
        new RegExp(`<input[^>]*name="payerId"[^>]*value="${BO_BO.id}"[^>]*>`),
      ),
    ).toContain("checked");
    const checked = (id: string) =>
      tag(
        html,
        new RegExp(`<input[^>]*name="participantIds"[^>]*value="${id}"[^>]*>`),
      ).includes("checked");
    expect([AUNG, BO_BO, CHIT].map((m) => checked(m.id))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("starts an equal expense on Equally, with blank exact and shares rows", () => {
    const html = render();
    expect(
      tag(html, /<input[^>]*name="splitMode"[^>]*value="equal"[^>]*>/),
    ).toContain("checked");
    for (const name of ["exactAmounts", "shareCounts"]) {
      const inputs =
        html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`, "g")) ?? [];
      expect(
        inputs.map((input) => input.match(/value="([^"]*)"/)?.[1]),
      ).toEqual(["", "", ""]);
    }
  });

  it.each([
    ["exact", "exactAmounts", [600n, 634n], ["600", "634", ""]],
    ["shares", "shareCounts", [2n, 1n], ["2", "1", ""]],
  ] as const)(
    "starts a %s expense on its mode, each saved value in its member's row",
    (mode, name, values, rows) => {
      const html = render({
        expense: {
          ...DINNER,
          split: {
            mode,
            parts: [
              { participantId: AUNG.id, value: values[0] },
              { participantId: BO_BO.id, value: values[1] },
            ],
          },
        },
      });
      expect(
        tag(
          html,
          new RegExp(`<input[^>]*name="splitMode"[^>]*value="${mode}"[^>]*>`),
        ),
      ).toContain("checked");
      // Rows in member order (Aung, Bo Bo, Chit); Chit is not sharing: blank.
      const inputs =
        html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`, "g")) ?? [];
      expect(
        inputs.map((input) => input.match(/value="([^"]*)"/)?.[1]),
      ).toEqual(rows);
    },
  );

  it("matches saved values by member id, not position", () => {
    // Members listed in another order than the saved parts.
    const html = render({
      members: [CHIT, BO_BO, AUNG],
      expense: {
        ...DINNER,
        split: {
          mode: "shares",
          parts: [
            { participantId: AUNG.id, value: 3n },
            { participantId: BO_BO.id, value: 1n },
          ],
        },
      },
    });
    const inputs = html.match(/<input[^>]*name="shareCounts"[^>]*>/g) ?? [];
    expect(inputs.map((input) => input.match(/value="([^"]*)"/)?.[1])).toEqual([
      "",
      "1",
      "3",
    ]);
  });

  it("posts the group and expense ids as hidden fields", () => {
    const html = render();
    expect(html).toContain(
      `<input type="hidden" name="groupId" value="${GROUP_ID}"/>`,
    );
    expect(html).toContain(
      `<input type="hidden" name="expenseId" value="${DINNER.id}"/>`,
    );
  });

  // The server cannot know the browser's time zone: blank in the server
  // render, filled in after hydration (E2E: every edit that saves sends it).
  it("posts the browser's time zone as a hidden field, blank on the server", () => {
    expect(render()).toContain(
      '<input type="hidden" name="timeZone" value=""/>',
    );
  });

  it("shows Save and Delete… in the edit view, not the delete confirmation", () => {
    const html = render();
    expect(html).toMatch(/<h2[^>]*>Edit expense<\/h2>/);
    expect(html).toMatch(/<button type="submit"[^>]*>Save<\/button>/);
    expect(html).toMatch(/<button type="button"[^>]*>Delete…<\/button>/);
    expect(html).not.toContain("Delete expense</button>");
  });
});
