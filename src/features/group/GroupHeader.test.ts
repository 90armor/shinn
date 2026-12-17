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

  it("has a phone bar with ‹ Groups to the home list and a ⋯ Group menu", () => {
    const bar =
      outsideDialogs(render()).match(
        /<div data-group-phone-bar="true"[^>]*>[\s\S]*?<\/button><\/div>/,
      )?.[0] ?? "";
    expect(bar).toContain("md:hidden");
    expect(bar).toMatch(/<a [^>]*href="\/"[^>]*>.*Groups<\/a>/);
    expect(bar).toMatch(
      /<button [^>]*aria-label="Group menu"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"/,
    );
  });

  it("hides the header buttons below md, where the menu opens their dialogs", () => {
    const html = outsideDialogs(render());
    for (const name of ["Share summary", "Edit"]) {
      const button = html.match(
        new RegExp(`<button [^>]*>${name}</button>`),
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

  it("leaves Share summary out of the header and the menu with no expense", () => {
    const html = render({ withExpense: false });
    expect(html).not.toContain("Share summary");
    expect(html).toMatch(/>Settings<\/button>/);
  });

  it("hides the page's Share link field on phones unless the group was just created", () => {
    const field = (html: string) =>
      outsideDialogs(html).match(
        /<section aria-label="Share this group"[^>]*>/,
      )?.[0] ?? "";
    expect(field(render())).toContain("max-md:hidden");
    expect(field(render({ justCreated: true }))).not.toContain("max-md:hidden");
  });
});
