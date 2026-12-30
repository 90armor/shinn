import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Expense } from "@/features/expense/service";
import { GroupHeader } from "./GroupHeader";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const EXPENSE: Expense = {
  id: "9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a",
  description: "Coffee",
  date: "2026-12-15",
  amount: { amount: 6_000n, currency: "MMK" },
  payer: AUNG,
  participants: [AUNG],
  split: { mode: "equal", participantIds: [AUNG.id] },
};

// Server-render (node environment, no jsdom): the first render, every Modal
// closed but in the markup. Opening the "⋯" menu, its items and the phone
// layout are browser behaviour (e2e/groupHeader.spec.ts).
function render({ withExpense = true, justCreated = false } = {}): string {
  return renderToStaticMarkup(
    createElement(GroupHeader, {
      groupId: GROUP_ID,
      name: "Office",
      currency: "MMK",
      summary: "MMK · 1 member · 6,000 spent",
      newestExpense: withExpense ? EXPENSE : undefined,
      transfers: [],
      justCreated,
    }),
  );
}

/** The markup outside every <dialog>: what shows before anything opens. */
function outsideDialogs(html: string): string {
  return html.replace(/<dialog[\s\S]*?<\/dialog>/g, "");
}

describe("GroupHeader", () => {
  it("shows the name as the heading and the meta line", () => {
    const html = render();
    expect(html).toMatch(/<h1[^>]*>Office<\/h1>/);
    expect(html).toContain("MMK · 1 member · 6,000 spent");
  });

  it("has a phone bar with a Back named Groups to the home list and one pill: the share icon and a ⋯ Group menu", () => {
    const bar =
      outsideDialogs(render()).match(
        /<div data-group-phone-bar="6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b"[^>]*>[\s\S]*?<\/button><\/div><\/div>/,
      )?.[0] ?? "";
    expect(bar).toContain("md:hidden");
    expect(bar).toMatch(/<a (?=[^>]*href="\/")[^>]*aria-label="Groups"/);
    expect(bar).toMatch(
      /<div class="[^"]*glass-float[^"]*"><button [^>]*aria-label="Share this link"[\s\S]*aria-label="Group menu"/,
    );
    // The name shows there only once the heading has scrolled away.
    expect(bar).not.toContain("Office");
    expect(bar).toMatch(
      /<button [^>]*aria-label="Group menu"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"/,
    );
  });

  it("has one row of Share summary, Copy link and Edit group, hidden below md", () => {
    const html = outsideDialogs(render());
    const header = html.slice(html.indexOf("<h1"));
    const names = [
      ...header.matchAll(/<button [^>]*aria-label="([^"]+)"/g),
    ].map((match) => match[1]);
    expect(names.slice(0, 3)).toEqual([
      "Share summary",
      "Copy link",
      "Edit group",
    ]);
    for (const name of names.slice(0, 3)) {
      const button = header.match(
        new RegExp(`<button [^>]*aria-label="${name}"[^>]*>`),
      )?.[0];
      expect(button, name).toContain("max-md:hidden");
    }
  });

  it("puts the Share link, Share summary and Settings in the ⋯ menu", () => {
    const dialogs = render().match(/<dialog[\s\S]*?<\/dialog>/g) ?? [];
    const menu = dialogs.find((dialog) => dialog.includes(">Settings<")) ?? "";
    expect(menu).toContain(">Share link</label>");
    expect(menu).toContain('aria-label="Copy link"');
    expect(menu).toMatch(/>Share summary<\/button>/);
    expect(menu).toMatch(/>Settings<\/button>/);
  });

  // On a phone an open group page has no Menu, the About link's other place.
  it("links to the About page at the end of the ⋯ menu", () => {
    const dialogs = render().match(/<dialog[\s\S]*?<\/dialog>/g) ?? [];
    const menu = dialogs.find((dialog) => dialog.includes(">Settings<")) ?? "";
    expect(menu).toMatch(/<a [^>]*href="\/about"[^>]*>About and privacy<\/a>/);
    expect(menu.indexOf('href="/about"')).toBeGreaterThan(
      menu.indexOf(">Settings<"),
    );
  });

  it("leaves Share summary out of the header and the menu with no expense", () => {
    const html = render({ withExpense: false });
    expect(html).not.toContain("Share summary");
    expect(html).toMatch(/>Settings<\/button>/);
  });

  it("shows the page's Share link field and notice only right after creating", () => {
    const field = (html: string) =>
      outsideDialogs(html).includes('aria-label="Share this group"');
    expect(field(render())).toBe(false);
    expect(field(render({ justCreated: true }))).toBe(true);
    // Below md the notice is alone and points to the bar's share icon.
    expect(render({ justCreated: true })).toMatch(
      /max-md:hidden"><label [^>]*>Share link/,
    );
  });
});
