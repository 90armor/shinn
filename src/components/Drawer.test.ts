import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Drawer, type DrawerProps } from "./Drawer";

// Server-render to an HTML string: runs in the node test environment, no jsdom.
// Opening (showModal), Esc, the backdrop and focus are browser behaviour: E2E.
function render(props: Partial<DrawerProps> = {}): string {
  return renderToStaticMarkup(
    createElement(
      Drawer,
      // children comes as createElement's third argument.
      {
        open: false,
        onClose: () => {},
        label: "Menu",
        ...props,
      } as DrawerProps,
      createElement("a", { href: "/" }, "Home"),
    ),
  );
}

describe("Drawer", () => {
  it("is a native dialog named by its label, holding the children", () => {
    const html = render();
    expect(html).toMatch(/^<dialog[^>]* aria-label="Menu"/);
    expect(html).toContain('<a href="/">Home</a>');
  });

  // showModal() opens it in the browser; the server HTML never has `open`,
  // which would show it as a non-modal dialog before hydration.
  it("is closed in server HTML, also when open is true", () => {
    expect(render()).not.toMatch(/^<dialog[^>]* open/);
    expect(render({ open: true })).not.toMatch(/^<dialog[^>]* open/);
  });
});
