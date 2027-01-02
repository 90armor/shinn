import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Expense } from "@/features/expense/service";
import { ShareSummary } from "./ShareSummary";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const SU = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Su" };
const EXPENSE: Expense = {
  id: "9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a",
  description: "Coffee",
  date: "2026-12-15",
  amount: { amount: 6_000n, currency: "MMK" },
  payer: AUNG,
  participants: [AUNG, SU],
  split: {
    mode: "exact",
    parts: [
      { participantId: AUNG.id, value: 3_000n, note: "Latte" },
      { participantId: SU.id, value: 3_000n, note: null },
    ],
  },
};

// Server-render (node environment, no jsdom): the first render only, the
// Modal closed but in the markup. Switching, copying and the full link are
// browser behaviour (e2e/shareSummary.spec.ts).
function render(): string {
  return renderToStaticMarkup(
    createElement(ShareSummary, {
      groupId: GROUP_ID,
      groupName: "Office",
      expenses: [EXPENSE, { ...EXPENSE, id: "older", description: "Taxi" }],
      transfers: [
        {
          from: SU,
          to: AUNG,
          amount: { amount: 3_000n, currency: "MMK" },
        },
      ],
    }),
  );
}

describe("ShareSummary", () => {
  // "Summary" with a share icon (Su, 2026-12-17); the name stays whole.
  it("has a ⤴ Summary button named Share summary and a dialog of that name", () => {
    const html = render();
    expect(html).toMatch(
      /<button[^>]*aria-label="Share summary"[^>]*><svg aria-hidden="true"[\s\S]*?<\/svg>Summary<\/button>/,
    );
    expect(html).toContain("<dialog");
    expect(html).toContain("Share summary</h2>");
  });

  it("opens on Latest, with the newest one's text and the group path", () => {
    const html = render();
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="expense"/);
    expect(html).toContain("COFFEE · Tue 15 Dec");
    expect(html).toContain("Aung  3,000 · Latte (paid)");
    // The server knows no origin: the path only until the browser renders.
    expect(html).toContain(`Split with Shinn · /groups/${GROUP_ID}`);
    expect(html).not.toContain("who pays whom");
    expect(html).not.toContain("Taxi");
  });

  it("offers the three choices and a Copy text action", () => {
    const html = render();
    expect(html).toContain(">Latest</span>");
    expect(html).toContain("All expenses");
    expect(html).toContain(">Who pays</span>");
    expect(html).toMatch(
      /<button[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Copy text<\/button>/,
    );
  });

  it("has no Share… button in the server render: it needs JavaScript", () => {
    expect(render()).not.toContain("Share…");
  });
});
