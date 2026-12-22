import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  RestoreExpenseButton,
  restoreDeletedExpense,
} from "./RestoreExpenseButton";

describe("restoreDeletedExpense (Undo on Expense deleted, and Restore)", () => {
  it("sends the group and expense ids, then toasts Expense restored", async () => {
    const showToast = vi.fn();
    const restore = vi.fn<
      (state: unknown, formData: FormData) => Promise<never>
    >(async () => ({ error: null }) as never);
    await restoreDeletedExpense("g1", "e1", showToast, restore);
    const formData = restore.mock.calls[0][1];
    expect(formData.get("groupId")).toBe("g1");
    expect(formData.get("expenseId")).toBe("e1");
    expect(showToast).toHaveBeenCalledWith("Expense restored");
  });

  it("toasts the service's message as an Error: line that stays", async () => {
    const showToast = vi.fn();
    const restore = vi.fn(
      async () =>
        ({
          error: {
            code: "CONFLICT",
            message: "Can't restore: Kyaw was removed from the group.",
          },
          values: {},
        }) as never,
    );
    await restoreDeletedExpense("g1", "e1", showToast, restore);
    expect(showToast).toHaveBeenCalledWith(
      "Error: Can't restore: Kyaw was removed from the group.",
      "failed",
    );
  });
});

describe("RestoreExpenseButton", () => {
  it("is named by the expense, with Restore as its text", () => {
    const html = renderToStaticMarkup(
      createElement(RestoreExpenseButton, {
        groupId: "g1",
        expenseId: "e1",
        name: "Lunch",
      }),
    );
    expect(html).toContain('aria-label="Restore: Lunch"');
    expect(html).toContain("Restore</button>");
  });
});
