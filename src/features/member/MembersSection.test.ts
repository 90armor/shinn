import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MembersSection, type MembersSectionProps } from "./MembersSection";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };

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

  it("with nets: shows each member's status next to the name, in the money colours", () => {
    const usd = (amount: bigint) => ({ amount, currency: "USD" as const });
    const html = render({
      nets: [
        { ...AUNG, net: usd(500n) },
        { ...BO_BO, net: usd(-500n) },
      ],
    });
    const items = html.match(/<li[\s\S]*?<\/li>/g) ?? [];
    expect(items[0]).toMatch(
      /<span class="(?:[^"]* )?text-owed(?: [^"]*)?">is owed \+USD 5\.00<\/span>/,
    );
    expect(items[1]).toMatch(
      /<span class="(?:[^"]* )?text-owe(?: [^"]*)?">owes −USD 5\.00<\/span>/,
    );
  });

  it("without nets: no status text", () => {
    expect(render()).not.toMatch(/is owed|owes|settled up/);
  });

  it("with no members: shows the empty text and the Add member button", () => {
    const html = render({ members: [] });
    expect(html).toContain("No members yet.");
    expect(html).toMatch(OPENER);
    expect(html).not.toContain("<li");
  });

  it("lists each member with its own Rename and Remove buttons", () => {
    const html = render();
    expect(html).not.toContain("No members yet.");
    const items = html.match(/<li[\s\S]*?<\/li>/g) ?? [];
    expect(items).toHaveLength(2);
    expect(items[0]).toContain(">Aung<");
    expect(items[0]).toContain('aria-label="Rename Aung"');
    expect(items[0]).toContain('aria-label="Remove Aung"');
    expect(items[1]).toContain(">Bo Bo<");
    expect(items[1]).toContain('aria-label="Rename Bo Bo"');
    expect(items[1]).toContain('aria-label="Remove Bo Bo"');
  });

  // Class check only: it proves the classes are rendered, not the layout.
  // Rename and Remove share one wrapper, the row's flex item, so shrink-0
  // must sit on it; without it a long name squeezes the buttons.
  it("keeps the Rename and Remove buttons from shrinking next to a long name", () => {
    const name = "a".repeat(100);
    const html = render({ members: [{ id: AUNG.id, name }] });
    const wrapper =
      html.match(
        new RegExp(
          `<div class="([^"]*)"><button[^>]*aria-label="Rename ${name}"`,
        ),
      )?.[1] ?? "";
    expect(wrapper).toMatch(/\bshrink-0\b/);
    expect(html).toMatch(new RegExp(`<button[^>]*aria-label="Remove ${name}"`));
    expect(html).toMatch(
      new RegExp(`<span class="min-w-0 break-words">${name}</span>`),
    );
  });
});
