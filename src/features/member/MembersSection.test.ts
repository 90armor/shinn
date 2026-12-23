import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Expense } from "@/features/expense/service";
import { MembersSection, type MembersSectionProps } from "./MembersSection";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };
const CHIT = { id: "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f", name: "Chit" };

/** An expense Aung paid, split equally. */
function expense(id: string, participants: (typeof AUNG)[]): Expense {
  return {
    id,
    description: id,
    date: "2026-12-05",
    amount: { amount: 1000n, currency: "USD" },
    payer: AUNG,
    participants,
    split: { mode: "equal", participantIds: participants.map((p) => p.id) },
  };
}

/** The visible text of some HTML, without the closed dialogs. */
function text(html: string): string {
  return html
    .replace(/<dialog[\s\S]*?<\/dialog>/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&");
}

// Server-render to an HTML string: runs in the node test environment, no jsdom.
function render(props: Partial<MembersSectionProps> = {}): string {
  return renderToStaticMarkup(
    createElement(MembersSection, {
      groupId: GROUP_ID,
      members: [AUNG, BO_BO],
      ...props,
    }),
  );
}

const OPENER =
  /<button type="button"[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Add member<\/button>/;

describe("MembersSection", () => {
  it("has no heading of its own (its tab names it) and the Add member button after the list", () => {
    const html = render();
    expect(html.replace(/<dialog[\s\S]*?<\/dialog>/g, "")).not.toContain("<h2");
    expect(html).toMatch(OPENER);
    expect(html.search(OPENER)).toBeGreaterThan(html.lastIndexOf("</li>"));
  });

  it("with nets: an unsigned bold amount, the words in the money colours, never a doubled sign", () => {
    const usd = (amount: bigint) => ({ amount, currency: "USD" as const });
    const html = render({
      members: [AUNG, BO_BO, CHIT],
      nets: [
        { ...AUNG, net: usd(500n) },
        { ...BO_BO, net: usd(-500n) },
        { ...CHIT, net: usd(0n) },
      ],
    });
    const items = (html.match(/<li[\s\S]*?<\/li>/g) ?? []).map(text);
    expect(items[0]).toContain("gets back 5.00 USD");
    expect(items[1]).toContain("owes 5.00 USD");
    expect(items[2]).toContain("settled up");
    expect(html).not.toMatch(/is owed|[+−]/);
    const raw = html.match(/<li[\s\S]*?<\/li>/g) ?? [];
    // As the Expenses rows: the amount bold (ink, not the money colour); the
    // words, first in the DOM so they read "owes 5.00 USD", shown under it.
    expect(raw[0]).toMatch(/class="[^"]*\btext-owed\b[^"]*">gets back</);
    expect(raw[1]).toMatch(/class="[^"]*\btext-owe\b[^"]*">owes</);
    for (const item of raw.slice(0, 2)) {
      expect(item).toMatch(/flex-col-reverse/);
      expect(item).toMatch(
        /<span class="[^"]*\bfont-semibold\b[^"]*">5\.00 <span[^>]*>USD<\/span>/,
      );
      expect(item).not.toMatch(/text-owed?\b[^"]*">5\.00/);
      expect(item).toMatch(/class="text-xs [^"]*">(gets back|owes)</);
    }
    // Settled up: the words alone, at the row's text size, no bold amount.
    expect(raw[2]).toMatch(/class="text-sm text-muted">settled up</);
    expect(raw[2]).toContain(
      '<span class="flex shrink-0 flex-col-reverse items-end text-right"><span class="text-sm text-muted">settled up</span></span>',
    );
  });

  it('with expenses: "In N of M expenses" counts the payer and the people sharing', () => {
    const html = render({
      members: [AUNG, BO_BO, CHIT],
      expenses: [expense("dinner", [AUNG, BO_BO]), expense("taxi", [BO_BO])],
    });
    const items = (html.match(/<li[\s\S]*?<\/li>/g) ?? []).map(text);
    expect(items[0]).toContain("In 2 of 2 expenses");
    expect(items[1]).toContain("In 2 of 2 expenses");
    expect(items[2]).toContain("In 0 of 2 expenses");
  });

  it('with no expenses: no "In N of M" line', () => {
    expect(render({ expenses: [] })).not.toContain(" of 0 expenses");
    expect(render()).not.toMatch(/In \d+ of/);
  });

  it("without nets: no status text", () => {
    expect(render()).not.toMatch(/gets back|owes|settled up/);
  });

  it("with no members: shows the empty text and the Add member button", () => {
    const html = render({ members: [] });
    expect(html).toContain("No members yet.");
    expect(html).toMatch(OPENER);
    expect(html).not.toContain("<li");
  });

  it("lists each member as one row button: initials, name and a chevron, no Rename or Remove button", () => {
    const html = render();
    expect(html).not.toContain("No members yet.");
    const items = html.match(/<li[\s\S]*?<\/li>/g) ?? [];
    expect(items).toHaveLength(2);
    const row = (items[0] ?? "").split("<dialog")[0];
    expect(row).toMatch(/^<li><button type="button"/);
    expect(row).toMatch(/<span aria-hidden="true"><span[^>]*>AU<\/span>/);
    expect(row).toContain(">Aung<");
    expect(row).toContain("<svg");
    expect(items[1]).toContain(">Bo Bo<");
    expect(html).not.toMatch(/aria-label="(Rename|Remove) /);
    expect(text(html)).not.toMatch(/\bRename\b/);
  });

  it("tints the initials like Who pays whom: owes clay, gets back green, settled grey", () => {
    const html = render({
      members: [AUNG, BO_BO, CHIT],
      nets: [
        { ...AUNG, net: { amount: 500n, currency: "USD" } },
        { ...BO_BO, net: { amount: -500n, currency: "USD" } },
        { ...CHIT, net: { amount: 0n, currency: "USD" } },
      ],
    });
    const circle = (initials: string) =>
      html.match(new RegExp(`<span class="([^"]*)">${initials}</span>`))?.[1] ??
      "";
    expect(circle("AU")).toContain("bg-owed-subtle text-owed");
    expect(circle("BB")).toContain("bg-owe-subtle text-owe");
    expect(circle("CH")).toContain("bg-field text-ink");
    // No nets given: no direction to show, so grey.
    expect(render()).toMatch(/<span class="[^"]*bg-field text-ink">AU<\/span>/);
  });

  // Class check only: it proves the classes are rendered, not the layout.
  it("keeps the net from shrinking next to a long name, which wraps instead", () => {
    const name = "a".repeat(100);
    const html = render({
      members: [{ id: AUNG.id, name }],
      nets: [{ id: AUNG.id, name, net: { amount: 500n, currency: "USD" } }],
    });
    expect(html).toMatch(
      new RegExp(`<span class="min-w-0 break-words">${name}</span>`),
    );
    const net =
      html.match(
        /<span class="([^"]*)"><span class="[^"]*">gets back<\/span>/,
      )?.[1] ?? "";
    expect(net).toMatch(/\bshrink-0\b/);
    expect(net).toMatch(/\btext-right\b/);
  });
});
