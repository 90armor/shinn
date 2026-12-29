import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { appError } from "@/lib/appError";
import type { Money } from "@/lib/money";
import {
  savePayment,
  SettleForm,
  showSettleToast,
  undoPayment,
} from "./SettleForm";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const AUNG = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" };
const BO_BO = { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" };
const MMK_631192: Money = { amount: 631192n, currency: "MMK" };

// Server-render to an HTML string: runs in the node test environment, no jsdom.
// Only the first render is visible here; pressing, the pause and focus are
// browser behaviour (e2e/markPaid.spec.ts).
function render(props: Partial<Parameters<typeof SettleForm>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(SettleForm, {
      groupId: GROUP_ID,
      from: BO_BO,
      to: AUNG,
      amount: MMK_631192,
      lastPaymentId: "",
      ...props,
    }),
  );
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

/** The first match of `pattern`; asserts there is one. */
function tag(html: string, pattern: RegExp): string {
  expect(html).toMatch(pattern);
  return html.match(pattern)![0];
}

function hiddenValue(html: string, name: string): string | undefined {
  return attr(
    tag(html, new RegExp(`<input type="hidden" name="${name}"[^>]*>`)),
    "value",
  );
}

describe("SettleForm", () => {
  it("is one submit button in a form, with no dialog, named by its words and the whole line", () => {
    const html = render();
    expect(html).not.toContain("<dialog");
    expect(html).toMatch(/^<form[\s\S]*<\/form>/);
    expect(html.match(/<button/g)).toHaveLength(1);
    const button = tag(html, /<button type="submit"[^>]*>/);
    // No aria-label: it would hide one of the two visible labels.
    expect(button).not.toContain("aria-label");
    expect(html).toContain(
      '<span class="sr-only">Bo Bo pays Aung 631,192 MMK</span></button>',
    );
  });

  it("says Mark paid on phones, with less side padding, and Mark as paid from sm up, to leave room for the names", () => {
    const html = render();
    expect(html).toMatch(
      /<span class="sm:hidden">Mark paid<\/span><span class="max-sm:hidden">Mark as paid<\/span>/,
    );
    expect(attr(tag(html, /<form[^>]*>/), "class")).toContain("shrink-0");
    expect(attr(tag(html, /<button[^>]*>/), "class")).toContain("max-sm:px-3");
  });

  it("takes a press on the first render, and looks dimmed while it does not", () => {
    const button = tag(render(), /<button[^>]*>/);
    expect(button).not.toMatch(/\s(aria-)?disabled=/);
    expect(attr(button, "class")).toContain("aria-disabled:opacity-50");
  });

  it("puts the line in hidden fields: group, who paid, who received", () => {
    const html = render();
    expect(hiddenValue(html, "groupId")).toBe(GROUP_ID);
    expect(hiddenValue(html, "fromId")).toBe(BO_BO.id);
    expect(hiddenValue(html, "toId")).toBe(AUNG.id);
  });

  it("sends the newest payment the page has seen, empty when there is none", () => {
    expect(hiddenValue(render(), "lastPaymentId")).toBe("");
    expect(hiddenValue(render({ lastPaymentId: "s-1" }), "lastPaymentId")).toBe(
      "s-1",
    );
  });

  it("sends an MMK amount over 1,000 as a plain decimal", () => {
    expect(hiddenValue(render(), "amount")).toBe("631192");
  });
});

describe("savePayment", () => {
  const LINE = { from: BO_BO, to: AUNG, amount: MMK_631192 };
  const save = async (settle: () => Promise<unknown>) => {
    const showToast = vi.fn();
    const formData = new FormData();
    formData.set("groupId", "g1");
    const action = vi.fn<
      (state: unknown, formData: FormData) => Promise<never>
    >(async () => (await settle()) as never);
    await savePayment(LINE, formData, showToast, action);
    expect(showToast).toHaveBeenCalledOnce();
    expect(action.mock.calls[0][1]).toBe(formData);
    return showToast.mock.calls[0];
  };

  it("says who paid whom how much, with Undo", async () => {
    const [message, extra] = await save(async () => ({
      error: null,
      settlementId: "s1",
    }));
    expect(message).toBe("Bo Bo paid Aung 631,192 MMK");
    expect(extra).toMatchObject({ label: "Undo" });
  });

  it("a line whose payments changed: Not saved, as failed", async () => {
    const [message, extra] = await save(async () => ({
      error: null,
      changed: true,
    }));
    expect(message).toMatch(/^Not saved: a payment between Bo Bo and Aung /);
    expect(extra).toBe("failed");
  });

  it("a rejected payment: Error, the payment and the reason, as failed", async () => {
    expect(
      await save(async () => ({
        error: appError("NOT_FOUND", "Group not found"),
      })),
    ).toEqual([
      "Error: Bo Bo pays Aung 631,192 MMK. Group not found",
      "failed",
    ]);
  });

  it("no connection: an Error toast too, never silent", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const [message, extra] = await save(() =>
      Promise.reject(new TypeError("Failed to fetch")),
    );
    expect(message).toMatch(
      /^Error: Bo Bo pays Aung 631,192 MMK\. Connection problem\. Try again\./,
    );
    expect(extra).toBe("failed");
  });
});

describe("showSettleToast (also a part payment's)", () => {
  it("names the amount it is given, with Undo; Not saved has none", () => {
    const showToast = vi.fn();
    const line = {
      from: BO_BO,
      to: AUNG,
      amount: { amount: 30_000n, currency: "MMK" as const },
    };
    const values = {
      groupId: GROUP_ID,
      fromId: BO_BO.id,
      toId: AUNG.id,
      amount: "30,000",
      lastPaymentId: "",
      lineAmount: "55167",
    };
    showSettleToast(
      { error: null, values, settlementId: "s1" },
      line,
      showToast,
    );
    showSettleToast({ error: null, values, changed: true }, line, showToast);
    expect(showToast.mock.calls).toEqual([
      [
        "Bo Bo paid Aung 30,000 MMK",
        expect.objectContaining({ label: "Undo" }),
      ],
      [expect.stringMatching(/^Not saved: /), "failed"],
    ]);
  });
});

describe("undoPayment (the paid toast's Undo)", () => {
  it("sends the group and payment ids, then toasts Payment undone", async () => {
    const showToast = vi.fn();
    const undo = vi.fn<(state: unknown, formData: FormData) => Promise<never>>(
      async () => ({ error: null }) as never,
    );
    await undoPayment("g1", "s1", showToast, undo);
    const formData = undo.mock.calls[0][1];
    expect(formData.get("groupId")).toBe("g1");
    expect(formData.get("settlementId")).toBe("s1");
    expect(showToast).toHaveBeenCalledWith("Payment undone");
  });

  it("toasts an Error: line when the undo fails", async () => {
    const showToast = vi.fn();
    const undo = vi.fn(async () => ({ error: "Could not undo." }) as never);
    await undoPayment("g1", "s1", showToast, undo);
    expect(showToast).toHaveBeenCalledWith(
      "Error: could not undo. Try again under Payments.",
      "failed",
    );
  });

  it("toasts the same when the request itself fails (no connection)", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const showToast = vi.fn();
    const undo = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
    await undoPayment("g1", "s1", showToast, undo).catch(() => {});
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "Error: could not undo. Try again under Payments.",
      "failed",
    );
  });
});
