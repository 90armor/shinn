import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Modal, type ModalProps } from "./Modal";

// Server-render to an HTML string (node, no jsdom). Opening, Esc and the
// sheet swipe run in the browser only: covered in E2E.
function render(props: Partial<ModalProps> = {}): string {
  return renderToStaticMarkup(
    createElement(Modal, {
      open: false,
      onClose: () => {},
      title: "Edit member",
      children: createElement("p", null, "Body"),
      ...props,
    } as ModalProps),
  );
}

function closeButton(html: string): string {
  return (
    html.match(
      /<button[^>]*data-modal-close=""[^>]*>[\s\S]*?<\/button>/,
    )?.[0] ?? ""
  );
}

describe("Modal", () => {
  // PR G (user's choice A): the ✕ ends the title row; the footer holds only
  // the real actions.
  it("closes from a ✕ icon button named Close at the end of the title row", () => {
    const html = render();
    const close = closeButton(html);
    expect(close).toContain('aria-label="Close"');
    expect(close).toMatch(
      /<svg aria-hidden="true"[^>]*><path d="M5 5l10 10M15 5L5 15"/,
    );
    expect(html.indexOf(close)).toBeGreaterThan(
      html.indexOf("Edit member</h2>"),
    );
    expect(html.indexOf(close)).toBeLessThan(html.indexOf("Body"));
  });

  // A round 44px button (its hover fill a circle, not a square). Its gap to
  // the dialog's top and right edge is E2E (phoneLayout.spec.ts).
  it("draws the ✕ as a 44px circle, nearer the edge than the content", () => {
    const classes =
      closeButton(render())
        .match(/class="([^"]*)"/)?.[1]
        .split(" ") ?? [];
    expect(classes).toEqual(
      expect.arrayContaining([
        "size-11",
        "rounded-full",
        "-mr-2.5",
        "glass-float",
      ]),
    );
    expect(classes).not.toContain("rounded-md");
  });

  it("has no footer without actions, and only the actions in it", () => {
    expect(render()).not.toMatch(/>Close<\/button>/);
    const html = render({
      actions: createElement("button", { type: "submit" }, "Save"),
    });
    expect(html).toMatch(
      /<div class="flex flex-wrap justify-end[^"]*"><button type="submit">Save<\/button><\/div>/,
    );
  });

  // The confirm card (mockup, the user's OK 2026-12-31): Cancel stands in for
  // the ✕, so nothing else but the actions may close it by touch.
  describe("confirm", () => {
    it("has no ✕ and no handle; other dialogs keep both", () => {
      const card = render({ confirm: true, title: "Delete expense?" });
      expect(card).toContain('data-confirm=""');
      expect(card).toContain("Delete expense?</h2>");
      expect(closeButton(card)).toBe("");
      expect(card).not.toContain("bg-border-strong");

      const sheet = render();
      expect(sheet).not.toContain("data-confirm");
      expect(closeButton(sheet)).not.toBe("");
      expect(sheet).toContain("bg-border-strong");
    });

    it("sits in the middle on a phone too, not at the bottom as a sheet", () => {
      const classes = (html: string) =>
        html.match(/^<dialog[^>]*class="([^"]*)"/)?.[1] ?? "";
      expect(classes(render({ confirm: true }))).not.toContain("max-sm:");
      expect(classes(render())).toContain("max-sm:mb-");
    });
  });

  // A list has one dialog per row: filled while closed, they were most of a
  // big group's page. That the content stays after a close is E2E.
  describe("lazy", () => {
    const actions = createElement("button", { type: "submit" }, "Save");

    it("is an empty dialog until it is opened", () => {
      expect(render({ lazy: true, actions })).toMatch(
        /^<dialog[^>]*><\/dialog>$/,
      );
    });

    it("names no title that is not there yet", () => {
      expect(render({ lazy: true })).not.toContain("aria-labelledby");
      expect(render({ lazy: true, open: true })).toContain("aria-labelledby");
    });

    it("has its title, body and actions once open, as without lazy", () => {
      const open = render({ lazy: true, open: true, actions });
      expect(open).toContain("Edit member</h2>");
      expect(open).toContain("<p>Body</p>");
      expect(open).toContain('<button type="submit">Save</button>');
      expect(open).toBe(render({ actions }));
    });
  });
});
