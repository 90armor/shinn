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
  participantIds: [],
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
  exactAmounts: "The amounts add up to MMK 599, not MMK 1,000",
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
      error: (field) => ERRORS[field],
    }),
  );
}

/** Each member's row in a section, keyed by the row's label. */
function rowsOf(html: string, legend: string): Map<string, string> {
  const fieldset = html.match(
    new RegExp(
      `<fieldset[^>]*>\\s*<legend[^>]*>${legend}</legend>[\\s\\S]*?</fieldset>`,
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

  it("gives each exact row a note field beside the amount, named for the person", () => {
    const row = rowsOf(render(), "Exact amounts").get("Aung")!;
    const inputs = row.match(/<input[^>]*>/g) ?? [];
    expect(inputs.map((input) => input.match(/name="([^"]*)"/)![1])).toEqual([
      "exactNotes",
      "exactAmounts",
    ]);
    expect(inputs[0]).toContain('aria-label="What Aung had (optional)"');
    expect(inputs[0]).toContain('placeholder="What? (optional)"');
    expect(inputs[0]).toContain('maxLength="40"');
    // The name labels the amount, as before.
    const amountId = inputs[1].match(/id="([^"]*)"/)![1];
    expect(row).toContain(`for="${amountId}"`);
    // Shares rows have no note.
    expect(rowsOf(render(), "Shares").get("Aung")).not.toContain("exactNotes");
  });

  it("shows a note error under its row, tied to the note field", () => {
    const html = renderToStaticMarkup(
      createElement(ExpenseFields, {
        currency: "MMK",
        members: MEMBERS,
        defaults: DEFAULTS,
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
      html.split("Error: The amounts add up to MMK 599, not MMK 1,000"),
    ).toHaveLength(2);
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
