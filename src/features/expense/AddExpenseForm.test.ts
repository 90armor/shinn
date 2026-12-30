import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ModalProps } from "@/components/Modal";
import type { CurrencyCode } from "@/lib/currency";
import {
  AddExpenseButton,
  AddExpenseForm,
  RepeatButton,
} from "./AddExpenseForm";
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
const MEMBERS = [
  { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" },
  { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" },
];

// Server-render to an HTML string: runs in the node test environment, no jsdom.
// Only the first render is visible here; opening, closing and focus are
// browser behaviour (PR manual test table).
function render(
  currency: CurrencyCode = "MMK",
  repeatFrom?: readonly Expense[],
  buttons: ReactNode[] = [
    createElement(RepeatButton, { key: "repeat" }),
    createElement(AddExpenseButton, { key: "add" }),
  ],
): string {
  return renderToStaticMarkup(
    createElement(
      AddExpenseForm,
      {
        groupId: GROUP_ID,
        currency,
        members: MEMBERS,
        repeatFrom,
      },
      ...buttons,
    ),
  );
}

function expense(id: string, description: string | null): Expense {
  return {
    id,
    description,
    date: "2026-12-11",
    amount: { amount: 3000n, currency: "MMK" },
    payer: MEMBERS[1],
    participants: MEMBERS,
    split: { mode: "equal", participantIds: MEMBERS.map((m) => m.id) },
  };
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

function tag(html: string, pattern: RegExp): string {
  const found = html.match(pattern)?.[0];
  if (!found)
    throw new Error(`No match for ${pattern} in ${html.slice(0, 120)}…`);
  return found;
}

describe("AddExpenseForm", () => {
  it("renders an Add expense opener button before the dialog", () => {
    const html = render();
    const [beforeDialog] = html.split("<dialog");
    expect(html).toContain("<dialog");
    expect(beforeDialog).toMatch(
      /<button type="button"[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Add expense<\/button>/,
    );
  });

  it("renders the dialog closed on the first render", () => {
    const dialog = tag(render(), /<dialog[^>]*>/);
    expect(dialog).not.toMatch(/\sopen[\s=>]/);
  });

  it("puts the fields in a form inside the dialog", () => {
    const html = render();
    const dialogBody = html.slice(html.indexOf("<dialog"));
    const form = tag(dialogBody, /<form[^>]*>[\s\S]*?<\/form>/);
    expect(attr(tag(form, /<form[^>]*>/), "id")).toBeTruthy();
    expect(form).toMatch(
      new RegExp(`<input type="hidden" name="groupId" value="${GROUP_ID}"/>`),
    );
    for (const name of [
      "amount",
      "description",
      "date",
      "payerId",
      "participantIds",
    ]) {
      expect(form).toMatch(new RegExp(`<input[^>]*name="${name}"`));
    }
  });

  // The server cannot know the browser's time zone: blank in the server
  // render, filled in after hydration (E2E: every add that saves sends it).
  it("posts the browser's time zone as a hidden field, blank on the server", () => {
    const form = tag(render(), /<form[^>]*>[\s\S]*?<\/form>/);
    expect(form).toContain('<input type="hidden" name="timeZone" value=""/>');
  });

  // The server cannot know the user's today (it runs in UTC): the date starts
  // blank here and the browser fills in its local today after hydration (E2E).
  // Our DatePicker, not the browser's date input: a button labelled "Date"
  // and a hidden input that posts the day.
  it("renders a Date picker, blank on the server", () => {
    const html = render();
    expect(html).toContain('<input type="hidden" name="date" value=""/>');
    expect(html).not.toContain('type="date"');
    expect(html).toMatch(/<label[^>]*>Date<\/label>/);
    expect(html).toMatch(/<button[^>]*>[\s\S]*?Choose a date/);
  });

  it("checks every member in Shared by on the first render", () => {
    const boxes =
      render().match(/<input[^>]*name="participantIds"[^>]*>/g) ?? [];
    expect(boxes).toHaveLength(MEMBERS.length);
    for (const box of boxes) expect(box).toContain('checked=""');
  });

  describe("split", () => {
    it("renders a Split radio (Equally, Exact amounts, Shares), Equally checked", () => {
      const html = render();
      expect(html).toMatch(/<legend[^>]*>Split<\/legend>/);
      const radios = html.match(/<input[^>]*name="splitMode"[^>]*>/g) ?? [];
      expect(radios.map((radio) => attr(radio, "value"))).toEqual([
        "equal",
        "exact",
        "shares",
      ]);
      expect(radios.map((radio) => radio.includes("checked"))).toEqual([
        true,
        false,
        false,
      ]);
      for (const label of ["Equally", "Exact amounts", "Shares"]) {
        expect(html).toContain(`>${label}</span>`);
      }
    });

    it("posts one hidden member id per member, in member order", () => {
      const ids = (
        render().match(/<input[^>]*name="splitMemberIds"[^>]*>/g) ?? []
      ).map((input) => attr(input, "value"));
      expect(ids).toEqual(MEMBERS.map((member) => member.id));
    });

    it.each([
      ["Exact amounts", "exactAmounts", "numeric", ""],
      // Everyone shares in a new expense, so everyone starts at 1.
      ["Shares", "shareCounts", "numeric", "1"],
    ])(
      "a %s fieldset (%s, %s) with one input per member, starting at %j, labelled with the member's name",
      (legend, name, inputMode, start) => {
        const html = render();
        const fieldset = tag(
          html,
          new RegExp(
            `<fieldset aria-labelledby="([^"]*)"[^>]*><div[^>]*>(?:<div[^>]*>)?<span id="\\1"[^>]*>${legend}</span>[\\s\\S]*?</fieldset>`,
          ),
        );
        expect(fieldset).toContain("min-w-0");
        const inputs =
          fieldset.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`, "g")) ??
          [];
        expect(inputs).toHaveLength(MEMBERS.length);
        for (const [i, input] of inputs.entries()) {
          expect(attr(input, "value")).toBe(start);
          expect(attr(input, "inputMode")).toBe(inputMode);
          const id = attr(input, "id");
          expect(fieldset).toContain(
            `<label for="${id}" class="text-sm font-medium text-ink">${MEMBERS[i].name}</label>`,
          );
        }
      },
    );

    // CSS only: the checked Split radio shows its section, before hydration
    // and after React's form reset too. Class check; the browser is E2E.
    it("shows each section only while its mode is checked", () => {
      const html = render();
      const section = (pattern: RegExp) =>
        attr(tag(html, pattern), "class") ?? "";
      expect(html).toMatch(/<div id="[^"]*" class="[^"]*group\/split[^"]*">/);
      for (const [mode, pattern] of [
        [
          "equal",
          /<div class="[^"]*"><fieldset aria-labelledby="[^"]*" aria-describedby="[^"]*" class="flex min-w-0 flex-col gap-1.5"><div[^>]*><span[^>]*>Shared by/,
        ],
        ["exact", /<fieldset[^>]*>(?:<div[^>]*>)+<span[^>]*>Exact amounts/],
        ["shares", /<fieldset[^>]*>(?:<div[^>]*>)+<span[^>]*>Shares/],
      ] as const) {
        const classes = section(pattern).split(" ");
        expect(classes).toContain("hidden");
        expect(
          classes.some((c) =>
            c.startsWith(
              `group-has-[[name=splitMode][value=${mode}]:checked]/split:`,
            ),
          ),
        ).toBe(true);
      }
    });
  });

  it("ties the footer submit button to the form with form={id}", () => {
    const html = render();
    const formId = attr(tag(html, /<form[^>]*>/), "id");
    const submit = tag(html, /<button[^>]*type="submit"[^>]*>[^<]*<\/button>/);
    expect(attr(submit, "form")).toBe(formId);
    expect(submit).toMatch(
      />(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Add expense<\/button>$/,
    );
    // In the Modal footer, after the form, not inside it.
    expect(html.indexOf(submit)).toBeGreaterThan(html.indexOf("</form>"));
  });

  it("shows no error alert on the first render", () => {
    expect(render()).not.toContain('role="alert"');
  });

  // The amount rule ("at most …") shows only with an Amount error
  // (ExpenseFields.test.ts); a fresh form has no hint under Amount.
  it.each<[CurrencyCode, string, string]>([
    ["MMK", "numeric", "0"],
    ["KHR", "numeric", "0"],
    ["USD", "decimal", "0.00"],
  ])(
    "%s amount field: inputMode %j, placeholder %j, no hint before an error",
    (currency, inputMode, placeholder) => {
      const html = render(currency);
      const amount = tag(html, /<input[^>]*name="amount"[^>]*>/);
      expect(attr(amount, "inputMode")).toBe(inputMode);
      expect(attr(amount, "placeholder")).toBe(placeholder);
      expect(attr(amount, "aria-describedby")).toBeUndefined();
      expect(html).not.toContain("at most 9,999,999,999");
    },
  );

  it("`round` is an icon named Add expense, for the phone's bottom bar", () => {
    const [button] = render("MMK", undefined, [
      createElement(AddExpenseButton, { key: "add", round: true }),
    ]).split("<dialog");
    expect(button).toMatch(
      /^<button type="button" aria-label="Add expense" title="Add expense"[^>]*rounded-full[^>]*><svg[^>]*>.*<\/svg><\/button>$/,
    );
  });

  it("holds one form however many buttons open it", () => {
    const html = render("MMK", undefined, [
      createElement(AddExpenseButton, { key: "a" }),
      createElement(AddExpenseButton, { key: "b", round: true }),
    ]);
    expect(html.match(/<form/g)).toHaveLength(1);
  });

  describe("Repeat…", () => {
    it("is not offered without past expenses", () => {
      expect(render()).not.toContain("Repeat");
      expect(render("MMK", [])).not.toContain("Repeat");
    });

    it("is a secondary button before Add expense, with a closed dialog", () => {
      const html = render("MMK", [expense("e-1", "Coffee")]);
      const [beforeDialog] = html.split("<dialog");
      expect(beforeDialog).toMatch(
        /<button type="button"[^>]*bg-button[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Repeat…<\/button>/,
      );
      expect(beforeDialog.indexOf("Repeat…")).toBeLessThan(
        beforeDialog.indexOf(">Add expense<"),
      );
      expect(html).toContain("Repeat an expense");
      for (const dialog of html.match(/<dialog[^>]*>/g) ?? []) {
        expect(dialog).not.toMatch(/\sopen[\s=>]/);
      }
    });

    it("lists one row per description, newest copy first", () => {
      const html = render("MMK", [
        expense("e-3", "Coffee"),
        expense("e-2", "Taxi"),
        expense("e-1", "coffee"),
      ]);
      const rows = html.match(/Bo Bo paid · 11 Dec 2026/g) ?? [];
      expect(rows).toHaveLength(2);
      expect(html.indexOf(">Coffee<")).toBeLessThan(html.indexOf(">Taxi<"));
      expect(html).not.toContain(">coffee<");
    });
  });
});
