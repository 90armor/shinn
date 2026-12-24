import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ModalProps } from "@/components/Modal";
import {
  NO_PAYMENTS_TEXT,
  PaymentsSection,
  type PaymentsSectionProps,
} from "./PaymentsSection";
import type { Settlement } from "./service";

// These tests read what a dialog holds, but node can't press the button that
// first opens it, so the Modal here is not lazy: it has its content while
// closed. That it is empty until then: closedDialog.test.ts.
vi.mock("@/components/Modal", async (importOriginal) => {
  const { Modal } = await importOriginal<typeof import("@/components/Modal")>();
  return {
    Modal: (props: ModalProps) =>
      createElement(Modal, { ...props, lazy: false }),
  };
});

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };
const NOW = new Date("2026-11-30T10:00:00.000Z");

const RECENT: Settlement = {
  id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f",
  fromId: BO_BO.id,
  toId: AUNG.id,
  amount: { amount: 3000n, currency: "USD" },
  createdAt: new Date("2026-11-30T09:55:00.000Z"),
};
const OLDER: Settlement = {
  id: "4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a",
  fromId: AUNG.id,
  toId: BO_BO.id,
  amount: { amount: 1234n, currency: "USD" },
  createdAt: new Date("2026-11-20T08:00:00.000Z"),
};

// Server-render to an HTML string: only the first render (Modals closed).
function render(props: Partial<PaymentsSectionProps> = {}): string {
  return renderToStaticMarkup(
    createElement(PaymentsSection, {
      groupId: GROUP_ID,
      members: [AUNG, BO_BO],
      settlements: [RECENT, OLDER],
      now: NOW,
      ...props,
    }),
  );
}

describe("PaymentsSection", () => {
  it("has no heading of its own (its tab names it)", () => {
    expect(render().replace(/<dialog[\s\S]*?<\/dialog>/g, "")).not.toContain(
      "<h2",
    );
  });

  it("shows the empty text and no list when nothing was paid", () => {
    const html = render({ settlements: [] });
    expect(NO_PAYMENTS_TEXT).toBe("No payments recorded yet.");
    expect(html).toContain(NO_PAYMENTS_TEXT);
    expect(html).not.toContain("<ul");
  });

  it("lists payments in the given order with names, amount and relative time", () => {
    const items = [...render().matchAll(/<li[\s\S]*?<\/li>/g)].map((m) => m[0]);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain(">Bo Bo paid Aung</span>");
    expect(items[0]).toContain(">5 min ago</time>");
    expect(items[1]).toContain(">Aung paid Bo Bo</span>");
    expect(items[1]).toContain(">20 Nov 2026</time>");
  });

  it("puts the payments under day headings, as the Expenses list does", () => {
    const sections = render().match(/<section[\s\S]*?<\/section>/g) ?? [];
    expect(sections).toHaveLength(2);
    // Server render: the UTC day; the browser adds "Today" / "Yesterday".
    expect(sections[0]).toMatch(
      /<h3[^>]*><time dateTime="2026-11-30">Mon 30 Nov<\/time><\/h3>/,
    );
    expect(sections[0]).toContain(">Bo Bo paid Aung</span>");
    expect(sections[1]).toMatch(
      /<h3[^>]*><time dateTime="2026-11-20">Fri 20 Nov<\/time><\/h3>/,
    );
    expect(sections[1]).toContain(">Aung paid Bo Bo</span>");
  });

  it("shows the amount bold on the right as in Expenses, before the Undo button", () => {
    const item = render().match(/<li[\s\S]*?<\/li>/)?.[0] ?? "";
    const amount = item.search(
      /<span class="[^"]*\bfont-semibold\b[^"]*">30\.00 <span[^>]*>USD<\/span><\/span>/,
    );
    expect(amount).toBeGreaterThan(item.indexOf("</time>"));
    expect(amount).toBeLessThan(item.indexOf("Undo</button>"));
  });

  it("gives each payment its own Undo button, named by the line", () => {
    const html = render();
    expect(html).toMatch(
      /<button type="button"[^>]*aria-label="Undo payment: Bo Bo paid Aung 30.00 USD"[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Undo<\/button>/,
    );
    expect(html).toContain(
      'aria-label="Undo payment: Aung paid Bo Bo 12.34 USD"',
    );
    expect(html).toContain(
      `<input type="hidden" name="settlementId" value="${RECENT.id}"/>`,
    );
  });

  it("wraps long names instead of overflowing", () => {
    const long = { ...AUNG, name: "x".repeat(100) };
    const html = render({ members: [long, BO_BO] });
    expect(html).toMatch(
      new RegExp(
        `<span class="[^"]*min-w-0 break-words[^"]*">Bo Bo paid ${long.name}</span>`,
      ),
    );
  });

  it("shows a payment whose member is missing as Unknown member, not a crash", () => {
    // The page never gets here (toBalanceView throws on such data first); the
    // section itself still renders on its own.
    const html = render({ members: [AUNG] });
    expect(html).toContain(">Unknown member paid Aung</span>");
  });
});
