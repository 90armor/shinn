import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AddExpenseForm } from "@/features/expense/AddExpenseForm";
import type { Expense } from "@/features/expense/service";
import type { Settlement } from "@/features/settlement/service";
import type { Money } from "@/lib/money";
import type { BalanceView } from "./balanceView";
import { WhoPaysWhomCard } from "./WhoPaysWhomCard";

const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };
const CHIT = { id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f", name: "Chit" };
const DAW = { id: "4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a", name: "Daw" };

const usd = (amount: bigint): Money => ({ amount, currency: "USD" });

// Example 1 of src/lib/balance.test.ts, plus Daw with no expenses.
const EXAMPLE_1: BalanceView = {
  hasExpenses: true,
  members: [
    { ...AUNG, net: usd(6667n) },
    { ...BO_BO, net: usd(-3334n) },
    { ...CHIT, net: usd(-3333n) },
    { ...DAW, net: usd(0n) },
  ],
  transfers: [
    { from: BO_BO, to: AUNG, amount: usd(3334n) },
    { from: CHIT, to: AUNG, amount: usd(3333n) },
  ],
};

const ALL_SETTLED: BalanceView = {
  hasExpenses: true,
  members: [
    { ...AUNG, net: usd(0n) },
    { ...BO_BO, net: usd(0n) },
  ],
  transfers: [],
};

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const MEMBERS = [AUNG, BO_BO, CHIT, DAW];

// Server-render to an HTML string: runs in the node test environment, no jsdom.
const render = (
  view: BalanceView,
  members = MEMBERS,
  expenses: readonly Expense[] = [],
  settlements: readonly Settlement[] = [],
): string =>
  renderToStaticMarkup(
    createElement(
      AddExpenseForm,
      { groupId: GROUP_ID, currency: "USD", members, repeatFrom: expenses },
      createElement(WhoPaysWhomCard, {
        groupId: GROUP_ID,
        currency: "USD",
        members,
        view,
        settlements,
      }),
    ),
  );

const TAXI: Expense = {
  id: "e-1",
  description: "Taxi",
  date: "2026-12-11",
  amount: usd(10000n),
  payer: AUNG,
  participants: [AUNG, BO_BO, CHIT],
  split: { mode: "equal", participantIds: [AUNG.id, BO_BO.id, CHIT.id] },
};

/** Markup outside every <dialog>: the openers, not the Modal contents. */
const outsideDialogs = (html: string): string =>
  html.replace(/<dialog[\s\S]*?<\/dialog>/g, "");

/** Inner HTML of each <li> of the "Who pays whom" list. */
function listItemsHtml(html: string): string[] {
  const list =
    html.match(
      /<ul[^>]*aria-label="Who pays whom"[^>]*>([\s\S]*?)<\/ul>/,
    )?.[1] ?? "";
  return [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
}

/** Markup without the aria-hidden decoration (the initials circles). */
const withoutDecoration = (html: string): string =>
  html.replace(
    /<span aria-hidden="true"[\s\S]*?<\/svg><\/span>[\s\S]*?<\/span><\/span>/g,
    "",
  );

/** Text of each line, up to its Mark as paid button (decoration left out). */
const listItems = (html: string): string[] =>
  listItemsHtml(html).map((item) =>
    withoutDecoration(item)
      .split("<button")[0]
      .replace(/<[^>]*>/g, ""),
  );

describe("WhoPaysWhomCard", () => {
  it("is a region named Who pays whom, headed by how many payments settle everything", () => {
    const html = render(EXAMPLE_1);
    expect(html).toMatch(/^<section aria-label="Who pays whom"/);
    expect(html).toMatch(/<h2[^>]*>2 payments settle everything<\/h2>/);
    expect(html).toContain("Mark each one paid when the money changes hands.");
  });

  it("lists who pays whom in the given (greedy) order, in ink, never in money colours", () => {
    const html = render(EXAMPLE_1);
    expect(listItems(html)).toEqual([
      "Bo Bo pays Aung 33.34 USD",
      "Chit pays Aung 33.33 USD",
    ]);
    const list = html.match(/aria-label="Who pays whom"[^>]*>[\s\S]*?<\/ul>/);
    // Only the decorative initials circles use them.
    expect(withoutDecoration(list?.[0] ?? "")).not.toMatch(/text-owe/);
  });

  it("has the group's one main Add expense button, before the list", () => {
    const html = outsideDialogs(render(EXAMPLE_1));
    const openers =
      html.match(
        /<button[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Add expense<\/button>/g,
      ) ?? [];
    expect(openers).toHaveLength(1);
    expect(html.indexOf(">Add expense<")).toBeLessThan(html.indexOf("<ul"));
  });

  it("offers Repeat… before Add expense once there is an expense", () => {
    expect(outsideDialogs(render(EXAMPLE_1))).not.toContain("Repeat…");
    const html = outsideDialogs(render(EXAMPLE_1, MEMBERS, [TAXI]));
    expect(html).toMatch(
      /<button[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Repeat…<\/button>/,
    );
    expect(html.indexOf(">Repeat…<")).toBeLessThan(
      html.indexOf(">Add expense<"),
    );
  });

  it("gives each line its own Mark as paid button, carrying that line", () => {
    const html = render(EXAMPLE_1);
    // The page starts with its buttons live: only a change pauses them.
    expect(html).not.toContain("aria-disabled=");
    const lines = listItemsHtml(html);
    expect(lines).toHaveLength(2);
    const hidden = (line: string, name: string) =>
      line.match(
        new RegExp(`<input type="hidden" name="${name}" value="([^"]*)"`),
      )?.[1];
    expect(
      lines.map((line) => ({
        fromId: hidden(line, "fromId"),
        toId: hidden(line, "toId"),
        amount: hidden(line, "amount"),
      })),
    ).toEqual([
      { fromId: BO_BO.id, toId: AUNG.id, amount: "33.34" },
      { fromId: CHIT.id, toId: AUNG.id, amount: "33.33" },
    ]);
    expect(lines[0]).toContain(
      '<span class="sr-only">Bo Bo pays Aung 33.34 USD</span></button>',
    );
    expect(lines[1]).toContain(
      '<span class="sr-only">Chit pays Aung 33.33 USD</span></button>',
    );
  });

  it("tells each line the newest payment between its two members, empty when none", () => {
    const paid = (id: string, fromId: string, toId: string): Settlement => ({
      id,
      fromId,
      toId,
      amount: usd(100n),
      createdAt: new Date("2026-12-01T00:00:00Z"),
    });
    // Newest first. EXAMPLE_1's lines: Bo Bo -> Aung, Chit -> Aung.
    const html = render(
      EXAMPLE_1,
      MEMBERS,
      [],
      [
        paid("s-3", AUNG.id, CHIT.id), // the opposite direction
        paid("s-2", BO_BO.id, AUNG.id),
        paid("s-1", BO_BO.id, AUNG.id),
      ],
    );
    const sent = [
      ...html.matchAll(/name="lastPaymentId" value="([^"]*)"/g),
    ].map((match) => match[1]);
    expect(sent).toEqual(["s-2", ""]);
  });

  it("5 payments: shows 3 and Show all 5, the heading counts them all", () => {
    const html = render({
      ...EXAMPLE_1,
      transfers: [1n, 2n, 3n, 4n, 5n].map((amount) => ({
        from: BO_BO,
        to: AUNG,
        amount: usd(amount),
      })),
    });
    expect(html).toMatch(/<h2[^>]*>5 payments settle everything<\/h2>/);
    const list = html.match(/<ul[^>]*aria-label="Who pays whom"[\s\S]*?<\/ul>/);
    const lines = list?.[0].match(/<li[^>]*>/g) ?? [];
    expect(lines).toHaveLength(5);
    expect(lines.filter((line) => !line.includes(' hidden=""'))).toHaveLength(
      3,
    );
    expect(html).toMatch(/<button[^>]*>Show all 5<\/button>/);
  });

  it("leaves Repeat… and Add expense to the page's other places on phones", () => {
    expect(render(EXAMPLE_1, MEMBERS, [TAXI])).toMatch(
      /<div class="[^"]*max-md:hidden[^"]*"><button[^>]*>.*?Repeat….*?Add expense<\/button><\/div>/,
    );
  });

  it("one payment: singular heading", () => {
    const html = render({
      ...EXAMPLE_1,
      transfers: [EXAMPLE_1.transfers[0]],
    });
    expect(html).toMatch(/<h2[^>]*>1 payment settles everything<\/h2>/);
  });

  it("offers a part payment once, under the lines, and not when everyone is settled", () => {
    const html = render(EXAMPLE_1);
    expect(html.match(/Paid only part of it…/g)).toHaveLength(1);
    expect(html.indexOf("Paid only part of it…")).toBeGreaterThan(
      html.indexOf("</ul>"),
    );
    expect(render(ALL_SETTLED)).not.toContain("Paid only part of it…");
  });

  it("everyone settled: says so, no list and no Mark as paid, Add expense stays", () => {
    const html = render(ALL_SETTLED);
    expect(html).toMatch(/<h2[^>]*>Everyone is settled up<\/h2>/);
    expect(html).toContain("No payments needed.");
    expect(html).not.toContain("<ul");
    expect(html).not.toMatch(/Mark as paid/);
    expect(outsideDialogs(html)).toMatch(
      />(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Add expense<\/button>/,
    );
  });

  it("a payment left after its expense was deleted still shows as a line", () => {
    const html = render({
      hasExpenses: false,
      members: [
        { ...AUNG, net: usd(-1000n) },
        { ...BO_BO, net: usd(1000n) },
      ],
      transfers: [{ from: AUNG, to: BO_BO, amount: usd(1000n) }],
    });
    expect(listItems(html)).toEqual(["Aung pays Bo Bo 10.00 USD"]);
  });

  it("starts each line with initials circles: who pays (owe) → who is paid (owed), hidden from screen readers", () => {
    const [line] = listItemsHtml(render(EXAMPLE_1));
    const deco =
      line.match(
        /^<span aria-hidden="true"[\s\S]*?<\/svg><\/span>[\s\S]*?<\/span><\/span>/,
      )?.[0] ?? "";
    expect(deco.replace(/<[^>]*>/g, "")).toBe("BBAU");
    expect(deco).toMatch(/bg-owe-subtle text-owe[^"]*">BB</);
    expect(deco).toMatch(/bg-owed-subtle text-owed[^"]*">AU</);
  });

  it("never cuts names: each wraps whole (inline-block), a too-long one inside; from sm up the amount is its own right-aligned column, on phones under the names", () => {
    const long = { id: AUNG.id, name: "A".repeat(100) };
    const html = render({
      hasExpenses: true,
      members: [
        { ...long, net: usd(100n) },
        { ...BO_BO, net: usd(-100n) },
      ],
      transfers: [{ from: BO_BO, to: long, amount: usd(100n) }],
    });
    const [line] = listItemsHtml(html);
    const names = line.match(
      new RegExp(
        `<span class="([^"]*)"><span class="inline-block max-w-full">Bo Bo</span> <span class="text-muted">pays</span> <span class="inline-block max-w-full">${long.name}</span></span>`,
      ),
    );
    expect(names?.[1].split(/\s+/)).toEqual(
      expect.arrayContaining(["break-words", "sm:min-w-0", "sm:flex-1"]),
    );
    expect(names?.[1]).not.toContain("truncate");
    expect(line).toMatch(
      /<span class="flex min-w-0 flex-1 flex-col sm:contents"><span class="[^"]*break-words/,
    );
    const amount = line.match(
      /<span class="([^"]*)">1.00 <span class="text-xs font-medium text-muted">USD<\/span><\/span>/,
    );
    expect(amount?.[1].split(/\s+/)).toEqual(
      expect.arrayContaining([
        "sm:shrink-0",
        "sm:text-right",
        "sm:whitespace-nowrap",
        "tabular-nums",
        "max-sm:[overflow-wrap:anywhere]",
      ]),
    );
    expect(html.match(/<li class="([^"]*)"/)?.[1]).not.toContain("flex-wrap");
  });

  it("never offers Add expense with no members (the service would reject it)", () => {
    const html = outsideDialogs(render(ALL_SETTLED, []));
    expect(html).not.toMatch(
      />(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Add expense<\/button>/,
    );
    expect(html).not.toContain("<dialog");
  });

  it("keeps an edge in forced-colors mode, where its shadow is dropped", () => {
    expect(render(EXAMPLE_1)).toMatch(
      /^<section [^>]*class="[^"]*forced-colors:border[^"]*"/,
    );
  });

  // Audit item 8: a line between rows, none under the last one.
  it("draws no line under the last row", () => {
    const items = render(EXAMPLE_1).match(/<li class="([^"]*)"/g) ?? [];
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item).toContain("border-b");
      expect(item).toContain("last:border-b-0");
    }
  });
});
