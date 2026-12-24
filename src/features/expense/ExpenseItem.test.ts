import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ModalProps } from "@/components/Modal";
import { appError } from "@/lib/appError";
import { versionOf } from "./expenseVersion";
import {
  initialEditExpenseFormState,
  toEditExpenseFormState,
} from "./formState";
import {
  EditExpenseBody,
  ExpenseDetail,
  ExpenseItem,
  type EditExpenseBodyProps,
  type ExpenseItemProps,
} from "./ExpenseItem";
import type { Expense } from "./service";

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

// Server-render to an HTML string: only the first render (Modal closed,
// detail view) is visible here; opening, switching views and focus are
// browser behaviour (E2E). The edit view's body and the detail view are
// rendered on their own below.
function render(props: Partial<ExpenseItemProps> = {}): string {
  return renderToStaticMarkup(
    createElement(ExpenseItem, {
      groupId: GROUP_ID,
      currency: "MMK",
      members: [AUNG, BO_BO, CHIT],
      expense: DINNER,
      ...props,
    }),
  );
}

/** The edit view's body as it first opens: the expense as saved. */
function renderEdit({
  expense = DINNER,
  ...props
}: Partial<ExpenseItemProps & EditExpenseBodyProps> = {}): string {
  return renderToStaticMarkup(
    createElement(EditExpenseBody, {
      groupId: GROUP_ID,
      currency: "MMK",
      members: [AUNG, BO_BO, CHIT],
      base: expense,
      conflict: null,
      timeZone: "",
      state: initialEditExpenseFormState(GROUP_ID, expense),
      showErrors: true,
      ...props,
    }),
  );
}

function renderDetail(expense: Expense): string {
  return renderToStaticMarkup(createElement(ExpenseDetail, { expense }));
}

function tag(html: string, pattern: RegExp): string {
  return html.match(pattern)?.[0] ?? "";
}

/** The row button (the Modal's markup comes after it). */
function row(html: string): string {
  return tag(html, /^<button[\s\S]*?<\/button>/);
}

describe("ExpenseItem row", () => {
  it("is one button: description, who paid and how it is split, amount, chevron", () => {
    const button = row(render());
    expect(button).toMatch(/^<button type="button"/);
    expect(button).toContain(
      '<span class="font-medium break-words">Dinner</span>' +
        // Two inline-blocks: the line breaks only after the "·" (audit item 7).
        '<span class="text-sm break-words text-muted"><span class="inline-block max-w-full">Paid by Bo Bo ·</span> <span class="inline-block max-w-full">split 2 ways</span></span>',
    );
    // "1,234 MMK": the amount, then the currency small and muted.
    expect(button).toMatch(
      /<span class="tabular-nums whitespace-nowrap font-semibold">1,234 <span class="text-xs font-medium text-muted">MMK<\/span><\/span>/,
    );
    expect(button).toContain("<svg");
    // No date on the row: the list's date heading has it.
    expect(button).not.toContain("Dec");
  });

  it("names the row by its visible text, starting with the description (Label in Name)", () => {
    const button = row(render());
    expect(button).not.toContain("aria-label");
    expect(
      row(render({ expense: { ...DINNER, description: null } })),
    ).toContain(">No description<");
  });

  it("shows the short split words for exact and shares splits", () => {
    expect(
      row(
        render({
          expense: {
            ...DINNER,
            split: {
              mode: "exact",
              parts: [
                { participantId: AUNG.id, value: 834n, note: "Latte" },
                { participantId: BO_BO.id, value: 400n },
              ],
            },
          },
        }),
      ),
    ).toContain('<span class="inline-block max-w-full">split by amount</span>');
    // The long "Shared by" line with each part is gone from the row.
    expect(render()).not.toContain("Shared by Aung");
  });

  // 100 characters with no spaces (a description, or a name saved before the
  // 40/60 limits) must wrap inside the row; the amount stays on one line.
  it("wraps long text and keeps the amount on one line", () => {
    const LONG = "x".repeat(100);
    const button = row(
      render({
        expense: {
          ...DINNER,
          description: LONG,
          payer: { ...BO_BO, name: LONG },
        },
      }),
    );
    expect(button).toMatch(
      /<span class="(?=[^"]*\bmin-w-0\b)(?=[^"]*\bflex-1\b)[^"]*"><span class="font-medium break-words">x{100}<\/span>/,
    );
    expect(button).toContain(
      `<span class="text-sm break-words text-muted"><span class="inline-block max-w-full">Paid by ${LONG} ·</span> <span class="inline-block max-w-full">split 2 ways</span></span>`,
    );
    expect(button).toContain("whitespace-nowrap");
  });

  it("opens on the detail view: the description as title, Delete… and Edit", () => {
    const html = render();
    expect(html).toMatch(/<h2[^>]*>Dinner<\/h2>/);
    expect(html).toMatch(
      /<button type="button"[^>]*class="[^"]*\bbg-danger-subtle\b[^"]*\bsm:mr-auto\b[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)Delete…<\/button>/,
    );
    expect(html).toMatch(
      /<button type="button"[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Edit<\/button>/,
    );
    expect(html).toContain("Who owes what");
    // The edit form and the delete confirmation are other views.
    expect(html).not.toContain('name="amount"');
    expect(html).not.toContain("Delete expense</button>");
  });

  it("titles an expense without a description No description", () => {
    expect(render({ expense: { ...DINNER, description: null } })).toMatch(
      /<h2[^>]*>No description<\/h2>/,
    );
  });
});

describe("ExpenseDetail", () => {
  it("shows the date, the amount, who paid and how it is split", () => {
    const html = renderDetail(DINNER);
    expect(html).toContain('<time dateTime="2026-12-05">5 Dec 2026</time>');
    expect(html).toMatch(/>1,234 <span class="[^"]*text-muted">MMK<\/span>/);
    expect(html).toContain(">Paid by Bo Bo</span>");
    expect(html).toContain(">Split equally · 2 people</span>");
  });

  it("lists each person's part: the payer gets the rest back, the others owe the payer", () => {
    const html = renderDetail(DINNER);
    const items = html.split(/(?=<li)/).filter((p) => p.startsWith("<li"));
    expect(items).toHaveLength(2);
    // 1,234 / 2 = 617 each.
    expect(items[0]).toContain(">AU</span>");
    expect(items[0]).toContain(">Aung</span>");
    expect(items[0]).toMatch(/>617 <span[^>]*>MMK<\/span>/);
    expect(items[0]).toMatch(/class="[^"]*text-owe"[^>]*>owes Bo Bo</);
    expect(items[1]).toContain(">Bo Bo</span>");
    expect(items[1]).toMatch(/class="[^"]*text-owed"[^>]*>gets back 617 MMK</);
  });

  it("tints the initials like Who pays whom: the payer green, the others clay", () => {
    const html = renderDetail(DINNER);
    expect(html).toMatch(
      /<span class="[^"]*bg-owe-subtle text-owe">AU<\/span>/,
    );
    expect(html).toMatch(
      /<span class="[^"]*bg-owed-subtle text-owed">BB<\/span>/,
    );
  });

  it("shows exact notes and share counts under the names", () => {
    const exact = renderDetail({
      ...DINNER,
      split: {
        mode: "exact",
        parts: [
          { participantId: AUNG.id, value: 834n, note: "<b>Latte</b>" },
          { participantId: BO_BO.id, value: 400n, note: null },
        ],
      },
    });
    expect(exact).toContain(">Split by amount · 2 people<");
    // Escaped, like all text.
    expect(exact).toContain(
      '<span class="text-xs break-words text-muted">&lt;b&gt;Latte&lt;/b&gt;</span>',
    );
    expect(exact).toMatch(/>834 <span[^>]*>MMK<\/span>/);
    expect(exact).toContain(">gets back 834 MMK<");
    const shares = renderDetail({
      ...DINNER,
      split: {
        mode: "shares",
        parts: [
          { participantId: AUNG.id, value: 2n },
          { participantId: BO_BO.id, value: 1n },
        ],
      },
    });
    expect(shares).toContain(">2 shares</span>");
    expect(shares).toContain(">1 share</span>");
  });

  it("says paid when the payer alone shares it, and leaves out a payer who does not share", () => {
    const alone = renderDetail({
      ...DINNER,
      participants: [BO_BO],
      split: { mode: "equal", participantIds: [BO_BO.id] },
    });
    expect(alone).toMatch(/text-owed"[^>]*>paid</);
    const notSharing = renderDetail({
      ...DINNER,
      participants: [AUNG],
      split: { mode: "equal", participantIds: [AUNG.id] },
    });
    expect(notSharing.match(/<li/g)).toHaveLength(1);
    expect(notSharing).toContain(">owes Bo Bo<");
    expect(notSharing).toContain(">Paid by Bo Bo</span>");
  });
});

describe("EditExpenseBody", () => {
  it("starts the form from the expense (amount with commas, date, payer, participants)", () => {
    const html = renderEdit();
    // The DatePicker posts the saved day and shows it on its button.
    expect(html).toContain(
      '<input type="hidden" name="date" value="2026-12-05"/>',
    );
    expect(html).toMatch(/<button[^>]*>[\s\S]*?5 Dec 2026/);
    expect(tag(html, /<input[^>]*name="amount"[^>]*>/)).toContain(
      'value="1,234"',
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

  it("starts an equal expense on Equally, with blank exact rows and shares at 1 for its people", () => {
    const html = renderEdit();
    expect(
      tag(html, /<input[^>]*name="splitMode"[^>]*value="equal"[^>]*>/),
    ).toContain("checked");
    for (const [name, rows] of [
      ["exactAmounts", ["", "", ""]],
      // Chit does not share this expense.
      ["shareCounts", ["1", "1", ""]],
    ] as const) {
      const inputs =
        html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`, "g")) ?? [];
      expect(
        inputs.map((input) => input.match(/value="([^"]*)"/)?.[1]),
      ).toEqual(rows);
    }
  });

  it.each([
    ["exact", "exactAmounts", [600n, 634n], ["600", "634", ""]],
    ["shares", "shareCounts", [2n, 1n], ["2", "1", ""]],
  ] as const)(
    "starts a %s expense on its mode, each saved value in its member's row",
    (mode, name, values, rows) => {
      const html = renderEdit({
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
    const html = renderEdit({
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
    const html = renderEdit();
    expect(html).toContain(
      `<input type="hidden" name="groupId" value="${GROUP_ID}"/>`,
    );
    expect(html).toContain(
      `<input type="hidden" name="expenseId" value="${DINNER.id}"/>`,
    );
  });

  describe("after a save refused because the expense had changed", () => {
    const typed = {
      ...initialEditExpenseFormState(GROUP_ID, DINNER).values,
      description: "Dinner with Thida",
    };
    const state = toEditExpenseFormState(
      appError("CONFLICT", "This expense was changed since you opened it"),
      typed,
    );
    const current: Expense = {
      ...DINNER,
      amount: { amount: 4500n, currency: "MMK" },
      payer: AUNG,
    };
    const conflict = { base: DINNER, current, typed };

    it("shows what changed instead of the red error, and the merged form", () => {
      const html = renderEdit({ base: current, conflict, state });
      expect(html.match(/role="alert"/g)).toHaveLength(1);
      expect(html).toContain(
        "Not saved yet: this expense was changed since you opened it",
      );
      expect(html).not.toContain("Error:");
      expect(html).toContain("1,234 → 4,500 MMK");
      expect(html).toContain("Bo Bo → Aung");
      expect(tag(html, /<input[^>]*name="amount"[^>]*>/)).toContain(
        'value="4,500"',
      );
      expect(tag(html, /<input[^>]*name="description"[^>]*>/)).toContain(
        'value="Dinner with Thida"',
      );
    });

    it("bases the next save on the expense it now starts from", () => {
      const version = (expense: Expense) =>
        renderToStaticMarkup(
          createElement("input", {
            type: "hidden",
            name: "basedOn",
            value: versionOf(expense),
          }),
        );
      expect(renderEdit()).toContain(version(DINNER));
      expect(renderEdit({ base: current, conflict, state })).toContain(
        version(current),
      );
    });

    // Old text must never be sent as if it were based on the newest version.
    it("sends the version of the text it shows, not a newer base's", () => {
      const html = renderEdit({ base: current, state });
      expect(html).toContain('value="1,234"');
      expect(tag(html, /<input[^>]*name="basedOn"[^>]*>/)).toBe(
        renderToStaticMarkup(
          createElement("input", {
            type: "hidden",
            name: "basedOn",
            value: versionOf(DINNER),
          }),
        ),
      );
    });

    it("keeps what was typed until the refreshed expense is here", () => {
      const html = renderEdit({ state });
      expect(html).toContain("Not saved yet");
      expect(html).not.toContain("<dl");
      expect(html).toContain('value="Dinner with Thida"');
    });

    it("is gone once the dialog was closed on it", () => {
      const html = renderEdit({
        base: current,
        conflict,
        state,
        showErrors: false,
      });
      expect(html).not.toContain("Not saved yet");
      expect(html).toContain('value="Dinner"');
      expect(html).toContain('value="4,500"');
    });
  });

  // The server cannot know the browser's time zone: blank in the server
  // render, filled in after hydration (E2E: every edit that saves sends it).
  it("posts the browser's time zone as a hidden field, blank on the server", () => {
    expect(renderEdit()).toContain(
      '<input type="hidden" name="timeZone" value=""/>',
    );
  });
});
