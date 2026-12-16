import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GetStartedCard } from "./GetStartedCard";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "ဘိုဘို" };

// Server-render to an HTML string (node test environment, no jsdom): only the
// first render, Modals closed. Opening them and the refresh after the first
// expense are browser behaviour (e2e/createGroupMembers.spec.ts).
function render(members: readonly { id: string; name: string }[]): string {
  return renderToStaticMarkup(
    createElement(GetStartedCard, {
      groupId: GROUP_ID,
      currency: "MMK",
      members,
    }),
  );
}

/** Opener buttons only: the markup outside every <dialog>. */
function outsideDialogs(html: string): string {
  return html.replace(/<dialog[\s\S]*?<\/dialog>/g, "");
}

/** The <li> of step `n` (1-based). */
function step(html: string, n: number): string {
  const items = outsideDialogs(html).match(/<li[\s\S]*?<\/li>/g) ?? [];
  const found = items[n - 1];
  if (!found) throw new Error(`No step ${n} in ${html.slice(0, 120)}…`);
  return found;
}

describe("GetStartedCard", () => {
  it("is a region named Get started with two ordered steps", () => {
    const html = render([AUNG]);
    const id = html.match(/<section aria-labelledby="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}"`);
    expect(html).toMatch(/<h2[^>]*>Get started<\/h2>/);
    expect(html).toContain("Two steps and everyone knows who owes whom.");
    expect(html).toContain("<ol");
    expect(step(html, 1)).toContain("Who is in the group");
    expect(step(html, 2)).toContain("Add the first expense");
  });

  it("with no members: step 1 is not done, no Add expense, and says to add a member first", () => {
    const html = render([]);
    expect(step(html, 1)).toMatch(/aria-hidden="true"[^>]*>1<\/span>/);
    expect(step(html, 1)).not.toContain("Done");
    expect(step(html, 1)).toMatch(
      /<button[^>]*><span[^>]*>\+ Add member<\/span><\/button>/,
    );
    expect(step(html, 2)).toContain("Add a member first.");
    expect(outsideDialogs(html)).not.toMatch(/>Add expense<\/button>/);
  });

  it("with members: step 1 is done and shows a rename chip per member, in order", () => {
    const html = render([AUNG, BO_BO]);
    const first = step(html, 1);
    expect(first).toContain("✓");
    expect(first).toMatch(/class="sr-only">Done<\/span>/);
    const chips = [
      ...first.matchAll(
        /aria-label="Rename ([^"]+)"[^>]*><span[^>]*>([^<]+)<\/span><\/button>/g,
      ),
    ];
    expect(chips.map((m) => [m[1], m[2]])).toEqual([
      ["Aung", "Aung"],
      ["ဘိုဘို", "ဘိုဘို"],
    ]);
    expect(first).toMatch(
      /<button[^>]*><span[^>]*>\+ Add member<\/span><\/button>/,
    );
  });

  it("with members: step 2 is numbered 2 and has the Add expense button", () => {
    const second = step(render([AUNG]), 2);
    expect(second).toMatch(/aria-hidden="true"[^>]*>2<\/span>/);
    expect(second).toMatch(/<button type="button"[^>]*>Add expense<\/button>/);
    expect(second).not.toContain("Add a member first.");
  });
});
