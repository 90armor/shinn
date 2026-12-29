import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { toastMs, ToastViewport, toastOnSuccess } from "./Toast";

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

  it("builds the message and action from the finished state (Su paid Aung 30,000 MMK + Undo)", async () => {
    const showToast = vi.fn();
    const onAction = vi.fn();
    const wrapped = toastOnSuccess(
      async (): Promise<State> => ({ error: null, id: "p1" }),
      (state) => ({
        message: "Su paid Aung 30,000 MMK",
        extra: { label: "Undo", onAction: () => onAction(state.id) },
      }),
      showToast,
    );
    await wrapped({ error: null }, new FormData());
    const [message, action] = showToast.mock.calls[0];
    expect(message).toBe("Su paid Aung 30,000 MMK");
    action.onAction();
    expect(onAction).toHaveBeenCalledWith("p1");
  });
});

describe("ToastViewport", () => {
  const render = (toast: Parameters<typeof ToastViewport>[0]["toast"]) =>
    renderToStaticMarkup(
      createElement(ToastViewport, {
        toast,
        onAction: () => {},
        onDismiss: () => {},
      }),
    );

  it("is an empty polite status region, fixed at the bottom, until a toast shows", () => {
    const html = render(null);
    expect(html).toMatch(
      /^<div role="status" aria-live="polite" data-toast-region="" class="[^"]*fixed[^"]*"><\/div>$/,
    );
    expect(html).toContain("bottom-[var(--toast-bottom,var(--bottom-gap))]");
  });

  it("centres on the main column from md: the sidebar (w-60, lg w-70) is left of it", () => {
    // left = sidebar 15rem (17.5rem from lg) + the 0.75rem side gap; not inside a dialog, which
    // covers the whole window.
    expect(render(null)).toContain(
      "md:not-in-[dialog]:left-[calc(--spacing(63)+var(--edge-left))] lg:not-in-[dialog]:left-[calc(--spacing(73)+var(--edge-left))]",
    );
  });

  it("shows the message on a card in the theme's colours, and the action as a named button", () => {
    const html = render({
      id: 1,
      message: "Su paid Aung 30,000 MMK",
      extra: { label: "Undo", ariaLabel: "Undo payment", onAction: () => {} },
    });
    expect(html).toMatch(/<div class="[^"]*\bbg-toast\b[^"]*\btext-ink\b/);
    expect(html).toMatch(/<div class="[^"]*\bborder-border\b/);
    expect(html).toContain(">Su paid Aung 30,000 MMK</span>");
    expect(html).toMatch(
      /<button type="button" aria-label="Undo payment"[^>]*>Undo<\/button>/,
    );
    // 36px to look at, 44px to tap.
    expect(html).toMatch(
      /aria-label="Undo payment" class="[^"]*\bmin-h-9\b[^"]*before:-inset-y-1\b/,
    );
  });

  const buttons = (html: string) =>
    [...html.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map(([, n]) => n);

  it("always ends with a 44px ✕ named Dismiss, the only button without an action", () => {
    const html = render({ id: 2, message: "Link copied" });
    expect(buttons(html)).toEqual(["Dismiss"]);
    expect(html).toMatch(/<button[^>]*\bsize-11\b[^>]*aria-label="Dismiss"/);
  });

  it("starts with a green check, or a red cross when it says something failed", () => {
    const done = render({ id: 2, message: "Link copied" });
    expect(done).toMatch(/<span class="[^"]*\btext-owed\b[^"]*"><svg/);
    expect(done).not.toContain("text-danger");
    const failed = render({ id: 3, message: "Not saved: x", extra: "failed" });
    expect(failed).toContain(">Not saved: x</span>");
    expect(failed).toMatch(/<span class="[^"]*\btext-danger\b[^"]*"><svg/);
    expect(failed).not.toContain("text-owed");
    expect(buttons(failed)).toEqual(["Dismiss"]);
  });

  it("stays 4 seconds, 8 with an action to reach, and a failed one until it is dismissed", () => {
    expect(toastMs()).toBe(4000);
    expect(toastMs({ label: "Undo", onAction: () => {} })).toBe(8000);
    expect(toastMs("failed")).toBeNull();
  });
});
