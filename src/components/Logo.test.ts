import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Logo, type LogoProps } from "./Logo";

// Server-render to an HTML string: runs in the node test environment, no jsdom.
function render(props: LogoProps = {}): string {
  return renderToStaticMarkup(createElement(Logo, props));
}

describe("Logo", () => {
  it("is an image named Shinn", () => {
    const html = render();
    expect(html).toMatch(/^<svg[^>]* role="img"/);
    expect(html).toContain('aria-label="Shinn"');
  });

  it("draws the letters in the inherited text color and the coin in the owe token", () => {
    const html = render();
    expect(html).toContain('stroke="currentColor"');
    expect(html).toMatch(/<circle[^>]*class="fill-owe"/);
  });

  // A width attribute keeps an inline <svg> from filling its container, and
  // sizing by prop (not class) avoids clashes, as cx does not merge classes.
  it("sets width and height from the height prop, 32px by default", () => {
    expect(render()).toMatch(/^<svg[^>]* width="92" height="32"/);
    expect(render({ height: 48 })).toMatch(
      /^<svg[^>]* width="138" height="48"/,
    );
  });

  it("sets no class by default and passes the caller's className through", () => {
    expect(render()).not.toMatch(/^<svg[^>]* class=/);
    expect(render({ className: "mx-auto" })).toMatch(
      /^<svg[^>]* class="mx-auto"/,
    );
  });
});
