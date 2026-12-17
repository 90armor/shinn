import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MembersSection, type MembersSectionProps } from "./MembersSection";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };
const CHIT = { id: "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f", name: "Chit" };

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

const OPENER = /<button type="button"[^>]*>Add member<\/button>/;

describe("MembersSection", () => {
  it("has no heading of its own (its tab names it) and the Add member button after the list", () => {
    const html = render();
    expect(html.replace(/<dialog[\s\S]*?<\/dialog>/g, "")).not.toContain("<h2");
    expect(html).toMatch(OPENER);
    expect(html.search(OPENER)).toBeGreaterThan(html.lastIndexOf("</li>"));
  });

  it("with nets: words and an unsigned amount in the money colours, never a doubled sign", () => {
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
    expect(raw[0]).toMatch(/class="[^"]*\btext-owed\b[^"]*">gets back /);
    expect(raw[1]).toMatch(/class="[^"]*\btext-owe\b[^"]*">owes /);
  });

  it('with expenses: "In N of M expenses" counts the payer and the people sharing', () => {
    const html = render({
      members: [AUNG, BO_BO, CHIT],
      expenses: [
        { payer: AUNG, participants: [AUNG, BO_BO] },
        { payer: AUNG, participants: [BO_BO] },
      ],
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

  it("lists each member with initials and one Rename text button, no Remove button", () => {
    const html = render();
    expect(html).not.toContain("No members yet.");
    const items = html.match(/<li[\s\S]*?<\/li>/g) ?? [];
    expect(items).toHaveLength(2);
    expect(items[0]).toContain(">Aung<");
    expect(items[0]).toMatch(/<span aria-hidden="true"><span[^>]*>AU<\/span>/);
    expect(items[0]).toContain('aria-label="Rename Aung"');
    expect(items[1]).toContain(">Bo Bo<");
    expect(items[1]).toContain('aria-label="Rename Bo Bo"');
    // Remove lives inside the Rename dialog, not on the row.
    expect(html).not.toMatch(/aria-label="Remove /);
  });

  // Class check only: it proves the classes are rendered, not the layout.
  it("keeps the Rename button from shrinking next to a long name", () => {
    const name = "a".repeat(100);
    const html = render({ members: [{ id: AUNG.id, name }] });
    const wrapper =
      html.match(
        new RegExp(
          `<div class="([^"]*)"><button[^>]*aria-label="Rename ${name}"`,
        ),
      )?.[1] ?? "";
    expect(wrapper).toMatch(/\bshrink-0\b/);
    expect(html).toMatch(
      new RegExp(`<span class="min-w-0 break-words">${name}</span>`),
    );
  });
});
