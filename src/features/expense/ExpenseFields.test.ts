import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CurrencyCode } from "@/lib/currency";
import { ExpenseFields } from "./ExpenseFields";
import type { AddExpenseField } from "./formState";

const MEMBERS = [
  { id: "m-1", name: "Aung" },
  { id: "m-2", name: "Bo Bo" },
  { id: "m-3", name: "Chit" },
  { id: "m-4", name: "Daw" },
];

// The rows as sent: a different order from MEMBERS, and Daw missing (joined
// after the form was rendered), so an error can only land on the right row
// if it is matched by member id, not by position.
const DEFAULTS = {
  amount: "1,000",
  description: "Dinner",
  date: "2026-12-12",
  payerId: "m-1",
  participantIds: [] as string[],
  splitMode: "exact",
  splitMemberIds: ["m-3", "m-1", "m-2"],
  exactAmounts: ["", "600", "-1"],
  exactNotes: ["", "Latte", ""],
  shareCounts: ["x", "", ""],
};

const ERRORS: Partial<Record<AddExpenseField, string>> = {
  "exactAmounts.2": "Amount cannot be negative",
  "shareCounts.0": "Enter a whole number from 1 to 100",
  "exactAmounts.3": "Not shown: no row was sent at index 3",
  exactAmounts: "The amounts add up to 599 MMK, not 1,000 MMK",
};

// Server-render to an HTML string (node test environment, no jsdom).
function render(
  currency: CurrencyCode = "MMK",
  defaults: Partial<typeof DEFAULTS> = {},
): string {
  return renderToStaticMarkup(
    createElement(ExpenseFields, {
      currency,
      members: MEMBERS,
      defaults: { ...DEFAULTS, ...defaults },
      state: null,
      error: (field) => ERRORS[field],
    }),
  );
}

/** Each member's row in a section, keyed by the row's label. */
function rowsOf(html: string, legend: string): Map<string, string> {
  const fieldset = html.match(
    new RegExp(
      // Its name is a <span> the fieldset points to: beside it, the live total.
      `<fieldset aria-labelledby="([^"]*)"[^>]*><div[^>]*>(?:<div[^>]*>)?<span id="\\1"[^>]*>${legend}</span>[\\s\\S]*?</fieldset>`,
    ),
  )?.[0];
  if (!fieldset) throw new Error(`No ${legend} fieldset`);
  // The section's own error follows the last row; leave it out of that row.
  const rows = fieldset
    .replace(/<p [^>]*>Error: [^<]*<\/p><\/fieldset>$/, "</fieldset>")
    .split('<div class="min-w-0 break-words">')
    .slice(1);
  return new Map(
    rows.map((row) => [row.match(/<label[^>]*>([^<]*)<\/label>/)![1], row]),
  );
}

describe("ExpenseFields split rows", () => {
  it("shows a row error under the member it was sent for, by id", () => {
    const exact = rowsOf(render(), "Exact amounts");
    const withError = [...exact].filter(([, row]) => row.includes("Error:"));
    expect(withError.map(([name]) => name)).toEqual(["Bo Bo"]);
    const row = exact.get("Bo Bo")!;
    expect(row).toContain("Error: Amount cannot be negative");
    expect(row).toContain('aria-invalid="true"');
    const errorId = row.match(/<p id="([^"]+)"[^>]*>Error:/)![1];
    expect(row).toMatch(
      new RegExp(`<input[^>]*aria-describedby="[^"]*${errorId}[^"]*"`),
    );
  });

  it("gives each exact row the amount, then a note field named for the person", () => {
    const row = rowsOf(render(), "Exact amounts").get("Aung")!;
    const inputs = row.match(/<input[^>]*>/g) ?? [];
    expect(inputs.map((input) => input.match(/name="([^"]*)"/)![1])).toEqual([
      "exactAmounts",
      "exactNotes",
    ]);
    expect(inputs[1]).toContain('aria-label="What Aung had (optional)"');
    expect(inputs[1]).toContain('placeholder="What? (optional)"');
    expect(inputs[1]).toContain('maxLength="40"');
    // The name labels the amount, as before.
    const amountId = inputs[0]!.match(/id="([^"]*)"/)![1];
    expect(row).toContain(`for="${amountId}"`);
    // Shares rows have no note.
    expect(rowsOf(render(), "Shares").get("Aung")).not.toContain("exactNotes");
  });

  it.each<[CurrencyCode, string]>([
    ["MMK", "0"],
    ["USD", "0.00"],
  ])(
    "shows an empty %s amount as %s, like the Amount field",
    (currency, zero) => {
      const row = rowsOf(render(currency), "Exact amounts").get("Daw")!;
      const amount = row.match(/<input[^>]*name="exactAmounts"[^>]*>/)![0];
      expect(amount).toContain(`placeholder="${zero}"`);
      expect(amount).toContain('value=""');
    },
  );

  it("shows a note error under its row, tied to the note field", () => {
    const html = renderToStaticMarkup(
      createElement(ExpenseFields, {
        currency: "MMK",
        members: MEMBERS,
        defaults: DEFAULTS,
        state: null,
        error: (field) =>
          field === "exactNotes.1"
            ? "A note must be at most 40 characters"
            : undefined,
      }),
    );
    const row = rowsOf(html, "Exact amounts").get("Aung")!;
    const errorId = row.match(/<p id="([^"]+)"[^>]*>Error: A note/)![1];
    const note = row.match(/<input[^>]*name="exactNotes"[^>]*>/)![0];
    expect(note).toContain(`aria-describedby="${errorId}"`);
    expect(note).toContain('aria-invalid="true"');
  });

  it("shows an amount error before a note error, in the fields' order", () => {
    const html = renderToStaticMarkup(
      createElement(ExpenseFields, {
        currency: "MMK",
        members: MEMBERS,
        defaults: DEFAULTS,
        state: null,
        error: (field) =>
          field === "exactAmounts.1" || field === "exactNotes.1"
            ? field
            : undefined,
      }),
    );
    const row = rowsOf(html, "Exact amounts").get("Aung")!;
    expect(row.match(/Error: [\w.]+/g)).toEqual([
      "Error: exactAmounts.1",
      "Error: exactNotes.1",
    ]);
  });

  it("keeps each section's row errors in its own section", () => {
    const shares = rowsOf(render(), "Shares");
    const withError = [...shares].filter(([, row]) => row.includes("Error:"));
    expect(withError.map(([name]) => name)).toEqual(["Chit"]);
    expect(shares.get("Chit")).toContain(
      "Error: Enter a whole number from 1 to 100",
    );
  });

  it("gives a member with no sent row no row error (it goes to the top)", () => {
    const html = render();
    expect(rowsOf(html, "Exact amounts").get("Daw")).not.toContain("Error:");
    expect(html).not.toContain("Not shown");
  });

  it("refills each row by member id and shows the section error once", () => {
    const html = render();
    const exact = rowsOf(html, "Exact amounts");
    const valueOf = (list: string) => (name: string) =>
      exact
        .get(name)!
        .match(
          new RegExp(`<input[^>]*name="${list}"[^>]*\\svalue="([^"]*)"`),
        )![1];
    const names = ["Aung", "Bo Bo", "Chit", "Daw"];
    expect(names.map(valueOf("exactAmounts"))).toEqual(["600", "-1", "", ""]);
    expect(names.map(valueOf("exactNotes"))).toEqual(["Latte", "", "", ""]);
    expect(
      html.split("Error: The amounts add up to 599 MMK, not 1,000 MMK"),
    ).toHaveLength(2);
  });

  it("starts shares at 1 for each person sharing", () => {
    const html = render("MMK", {
      splitMode: "equal",
      participantIds: ["m-1", "m-4"],
      splitMemberIds: [],
      shareCounts: [],
    });
    const values = [...rowsOf(html, "Shares")].map(([name, row]) => [
      name,
      row.match(/<input[^>]*name="shareCounts"[^>]*\svalue="([^"]*)"/)![1],
    ]);
    expect(values).toEqual([
      ["Aung", "1"],
      ["Bo Bo", ""],
      ["Chit", ""],
      ["Daw", "1"],
    ]);
  });

  // The browser fills them in after hydration (E2E): the amounts are what it
  // reads from the fields.
  it("has a polite live line for Equally and Exact amounts, empty at first", () => {
    const html = render();
    expect(html.match(/<p aria-live="polite"[^>]*><\/p>/g)).toHaveLength(2);
  });

  it.each([
    ["MMK", "numeric"],
    ["KHR", "numeric"],
    ["USD", "decimal"],
  ] as const)(
    "exact rows in %s use inputMode %s (shares are always numeric)",
    (currency, inputMode) => {
      const html = render(currency);
      const modeOf = (legend: string) =>
        [...rowsOf(html, legend).values()].map(
          (row) => row.match(/<input[^>]*\sinputMode="([^"]*)"/)![1],
        );
      expect(modeOf("Exact amounts")).toEqual(Array(4).fill(inputMode));
      expect(modeOf("Shares")).toEqual(Array(4).fill("numeric"));
    },
  );

  it.each(["", "percent"])(
    "checks Equally when the sent mode is %j (a forged or missing mode)",
    (splitMode) => {
      const radios =
        render("MMK", { splitMode }).match(
          /<input[^>]*name="splitMode"[^>]*>/g,
        ) ?? [];
      expect(
        radios
          .filter((radio) => /\schecked/.test(radio))
          .map((radio) => radio.match(/\svalue="([^"]*)"/)![1]),
      ).toEqual(["equal"]);
    },
  );

  it("checks the sent mode when it is a known one", () => {
    const radios =
      render("MMK", { splitMode: "shares" }).match(
        /<input[^>]*name="splitMode"[^>]*>/g,
      ) ?? [];
    expect(
      radios
        .filter((radio) => /\schecked/.test(radio))
        .map((radio) => radio.match(/\svalue="([^"]*)"/)![1]),
    ).toEqual(["shares"]);
  });
});

/** Renders with only the given field errors. */
function renderWithErrors(
  currency: CurrencyCode,
  errors: Partial<Record<AddExpenseField, string>>,
): string {
  return renderToStaticMarkup(
    createElement(ExpenseFields, {
      currency,
      members: MEMBERS,
      defaults: DEFAULTS,
      state: null,
      error: (field) => errors[field],
    }),
  );
}

describe("ExpenseFields layout (mockup C-Expense)", () => {
  it("puts Amount and Date side by side, Amount first, before Description", () => {
    const html = render();
    const pair = html.match(
      /<div class="grid grid-cols-2 items-start gap-3">([\s\S]*?)<\/div><div class="flex flex-col gap-1.5"><label[^>]*>Description/,
    );
    expect(pair).not.toBeNull();
    const inside = pair![1];
    expect(inside.indexOf('name="amount"')).toBeGreaterThan(-1);
    expect(inside.indexOf('name="date"')).toBeGreaterThan(
      inside.indexOf('name="amount"'),
    );
  });

  it("draws the Amount big and semibold", () => {
    const amount = render().match(/<input[^>]*name="amount"[^>]*>/)![0];
    expect(amount).toMatch(
      /class="[^"]*\btext-xl font-semibold tabular-nums\b/,
    );
    expect(amount).not.toMatch(/class="[^"]*\btext-base\b/);
  });

  it.each([
    ["MMK", "Whole numbers only, at most 9,999,999,999"],
    ["USD", "Up to 2 decimal places, at most 9,999,999,999.99"],
  ] as const)(
    "shows the %s amount rule only with an Amount error",
    (currency, rule) => {
      expect(renderWithErrors(currency, {})).not.toContain(rule);
      const html = renderWithErrors(currency, {
        amount: "Amount must be more than 0",
      });
      const amount = html.match(/<input[^>]*name="amount"[^>]*>/)![0];
      const ids = amount.match(/aria-describedby="([^"]*)"/)![1].split(" ");
      expect(ids).toHaveLength(2);
      expect(html).toContain(
        `<p id="${ids[0]}" class="text-sm text-muted">${rule}</p>`,
      );
      expect(html).toContain("Error: Amount must be more than 0");
    },
  );

  it("stops Description at 100 characters without a hint about it", () => {
    const html = render();
    const description = html.match(/<input[^>]*name="description"[^>]*>/)![0];
    expect(description).toContain('maxLength="100"');
    expect(description).not.toContain("aria-describedby");
    expect(html).not.toMatch(/Up to \d+ characters/);
  });

  it("draws Paid by and Shared by as pills, keeping native inputs", () => {
    const html = render("MMK", { splitMode: "equal" });
    for (const [legend, type] of [
      ["Paid by", "radio"],
      ["Shared by", "checkbox"],
    ]) {
      const fieldset = html.match(
        new RegExp(`<(legend|span)[^>]*>${legend}</\\1>[\\s\\S]*?</fieldset>`),
      )![0];
      const labels = fieldset.match(/<label class="[^"]*"/g) ?? [];
      expect(labels).toHaveLength(MEMBERS.length);
      for (const label of labels) expect(label).toContain("rounded-full");
      expect(fieldset.match(new RegExp(`type="${type}"`, "g"))).toHaveLength(
        MEMBERS.length,
      );
    }
  });

  // Columns sized to their words (compact), so "Exact amounts" fits its pill.
  it("draws Split as one segmented bar of three that never wraps", () => {
    const html = render("MMK", { splitMode: "shares" });
    const split = html.match(
      /<legend[^>]*>Split<\/legend><div class="grid grid-flow-col[^"]*auto-cols-auto[^"]*">([\s\S]*?)<\/fieldset>/,
    );
    expect(split).not.toBeNull();
    const labels = split![1].match(/<label class="[^"]*"/g) ?? [];
    expect(labels).toHaveLength(3);
    for (const label of labels) expect(label).toContain("whitespace-nowrap");
    const radios = split![1].match(/<input[^>]*>/g) ?? [];
    expect(radios.map((r) => r.match(/value="([^"]*)"/)![1])).toEqual([
      "equal",
      "exact",
      "shares",
    ]);
    expect(radios.filter((r) => r.includes("checked"))).toHaveLength(1);
    expect(radios[2]).toContain("checked");
  });
});
