import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TOAST_MS, ToastViewport, toastOnSuccess } from "./Toast";

type State = { error: string | null; id?: string };

describe("toastOnSuccess", () => {
  it("shows the toast once the action finishes without an error, and returns its state", async () => {
    const showToast = vi.fn();
    const done: State = { error: null };
    const wrapped = toastOnSuccess(
      async () => done,
      "Expense added",
      showToast,
    );
    await expect(wrapped({ error: null }, new FormData())).resolves.toBe(done);
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "Expense added",
      undefined,
    );
  });

  it("shows nothing on an error: errors stay in the form", async () => {
    const showToast = vi.fn();
    const wrapped = toastOnSuccess(
      async (): Promise<State> => ({ error: "Enter an amount" }),
      "Expense added",
      showToast,
    );
    await wrapped({ error: null }, new FormData());
    expect(showToast).not.toHaveBeenCalled();
  });

  it("builds the message and action from the finished state (Payment marked + Undo)", async () => {
    const showToast = vi.fn();
    const onAction = vi.fn();
    const wrapped = toastOnSuccess(
      async (): Promise<State> => ({ error: null, id: "p1" }),
      (state) => ({
        message: "Payment marked",
        extra: { label: "Undo", onAction: () => onAction(state.id) },
      }),
      showToast,
    );
    await wrapped({ error: null }, new FormData());
    const [message, action] = showToast.mock.calls[0];
    expect(message).toBe("Payment marked");
    action.onAction();
    expect(onAction).toHaveBeenCalledWith("p1");
  });
});

describe("ToastViewport", () => {
  const render = (toast: Parameters<typeof ToastViewport>[0]["toast"]) =>
    renderToStaticMarkup(
      createElement(ToastViewport, { toast, onAction: () => {} }),
    );

  it("is an empty polite status region, fixed at the bottom, until a toast shows", () => {
    const html = render(null);
    expect(html).toMatch(
      /^<div role="status" aria-live="polite" data-toast-region="" class="[^"]*fixed[^"]*"><\/div>$/,
    );
    expect(html).toContain("bottom-[var(--toast-bottom,--spacing(4))]");
  });

  it("centres on the main column from md: the sidebar (w-60) is left of it", () => {
    // left = sidebar 15rem + the 0.75rem side gap; not inside a dialog, which
    // covers the whole window.
    expect(render(null)).toContain("md:not-in-[dialog]:left-63");
  });

  it("shows the message in ink with paper text, and the action as a named button", () => {
    const html = render({
      id: 1,
      message: "Payment marked",
      extra: { label: "Undo", ariaLabel: "Undo payment", onAction: () => {} },
    });
    expect(html).toContain("bg-ink");
    expect(html).toContain("text-paper");
    expect(html).toContain(">Payment marked</span>");
    expect(html).toMatch(
      /<button type="button" aria-label="Undo payment"[^>]*>Undo<\/button>/,
    );
  });

  it("has no button without an action", () => {
    expect(render({ id: 2, message: "Link copied" })).not.toContain("<button");
  });

  it("shows a failed one as its message alone, with no button", () => {
    const html = render({ id: 3, message: "Not saved: x", extra: "failed" });
    expect(html).toContain(">Not saved: x</span>");
    expect(html).not.toContain("<button");
  });

  it("stays 4 seconds (mockup)", () => {
    expect(TOAST_MS).toBe(4000);
  });
});
