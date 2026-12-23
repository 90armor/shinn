import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Me } from "./me";
import { YouCardView } from "./YouCard";

// The view only: the browser's answer, taps and focus are E2E
// (e2e/whoAreYou.spec.ts).
const mmk = (amount: bigint) => ({ amount, currency: "MMK" as const });
const SU = { id: "su", name: "Su", net: mmk(-17250n) };
const AUNG = { id: "aung", name: "Aung", net: mmk(17250n) };

function render(me: Me | "loading", nets = [AUNG, SU]): string {
  return renderToStaticMarkup(
    createElement(YouCardView, {
      me,
      onAnswer: () => {},
      nets,
      expenses: [],
      settlements: [],
      transfers: [{ from: SU, to: AUNG, amount: mmk(17250n) }],
    }),
  );
}

/** The visible text (a closed dialog is not), one space between elements. */
function text(html: string): string {
  return html
    .replace(/<dialog[\s\S]*<\/dialog>/, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** `count` members: "Member 1", "Member 2", … */
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `m${i + 1}`,
    name: `Member ${i + 1}`,
    net: mmk(0n),
  }));

describe("YouCardView", () => {
  it("before the browser has read the answer: a blank card, as tall as You owe", () => {
    expect(render("loading")).toMatch(
      /^<div class="[^"]*min-h-18[^"]*"><\/div>$/,
    );
    expect(render(SU.id)).toMatch(/^<button [^>]*min-h-18/);
  });

  it("not answered: every member's name as a button, and Hide", () => {
    const html = render(undefined);
    expect(text(html)).toBe("Who are you? See what you owe. Aung Su");
    expect(html).toContain('aria-label="Hide"');
    expect(html.match(/<button/g)).toHaveLength(3);
  });

  it("9 members or more: 6 names and Show all", () => {
    expect(text(render(undefined, many(8)))).toMatch(/Member 8$/);
    expect(text(render(undefined, many(12)))).toMatch(
      /Member 5 Member 6 Show all 12$/,
    );
  });

  it("answered: what you owe or get back; no detail in the closed dialog", () => {
    const html = render(SU.id);
    expect(text(html)).toBe("SU You owe 17,250 MMK Pay Aung");
    expect(html).toContain("Su (you)");
    expect(html).not.toContain("How it adds up");
    expect(text(render(AUNG.id))).toBe("AU You get back 17,250 MMK From Su");
    expect(text(render("m1", many(1)))).toBe(
      "M1 You're settled up Nothing to pay",
    );
  });

  it("hidden: nothing", () => {
    expect(render(null)).toBe("");
  });

  it("a member removed since: asks again", () => {
    expect(text(render("gone"))).toMatch(/^Who are you\?/);
  });

  // Class check only: it proves the classes are rendered, not the layout.
  it("a long or Burmese name wraps inside its pill", () => {
    for (const name of ["W".repeat(40), "ကျော်ကျော်"]) {
      expect(render(undefined, [{ ...SU, name }])).toMatch(
        new RegExp(
          `<button [^>]*max-w-full[^>]*><span class="min-w-0 break-words">${name}<`,
        ),
      );
    }
  });
});
