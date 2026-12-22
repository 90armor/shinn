import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DELETED_EXPENSES_HEADING, DeletedExpenses } from "./DeletedExpenses";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const NOW = new Date("2026-12-22T10:00:00Z");

function render(deleted: Parameters<typeof DeletedExpenses>[0]["deleted"]) {
  return renderToStaticMarkup(
    createElement(DeletedExpenses, { groupId: GROUP_ID, deleted, now: NOW }),
  );
}

describe("DeletedExpenses", () => {
  it("renders nothing when nothing was deleted", () => {
    expect(render([])).toBe("");
  });

  it("lists each deleted expense with its amount, when, and Restore", () => {
    const html = render([
      {
        id: "e1",
        description: "Lunch",
        amount: { amount: 6000n, currency: "MMK" },
        deletedAt: new Date("2026-12-22T08:00:00Z"),
      },
      {
        id: "e2",
        description: null,
        amount: { amount: 1234n, currency: "USD" },
        deletedAt: new Date("2026-12-20T10:00:00Z"),
      },
    ]);
    expect(html).toContain(DELETED_EXPENSES_HEADING);
    expect(html).toContain('aria-labelledby="deleted-expenses"');
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toContain("Lunch");
    expect(html).toContain("6,000");
    expect(html).toContain('aria-label="Restore: Lunch"');
    expect(html).toContain('aria-label="Restore: No description"');
    expect(html).toContain('dateTime="2026-12-22T08:00:00.000Z"');
  });
});
