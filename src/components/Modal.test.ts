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

  // A round 44px button (its hover fill a circle, not a square), the cross
  // still on the content's right edge.
  it("draws the ✕ as a 44px circle lined up with the content edge", () => {
    const classes =
      closeButton(render())
        .match(/class="([^"]*)"/)?.[1]
        .split(" ") ?? [];
    expect(classes).toEqual(
      expect.arrayContaining(["size-11", "rounded-full", "-mr-3"]),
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
});
