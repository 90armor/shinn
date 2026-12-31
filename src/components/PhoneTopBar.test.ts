import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhoneTopBar } from "./PhoneTopBar";

// The scrolling itself is browser behaviour (e2e/phoneTopBar.spec.ts).
const render = (props: Partial<Parameters<typeof PhoneTopBar>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(PhoneTopBar, { end: createElement("i"), ...props }),
  );

describe("PhoneTopBar", () => {
  it("floats at the top below md and lets taps through between its buttons", () => {
    const bar = render()
      .match(/^<div class="([^"]*)"/)![1]
      .split(" ");
    expect(bar).toEqual(
      expect.arrayContaining(["fixed", "md:hidden", "pointer-events-none"]),
    );
    expect(render()).toContain("*:pointer-events-auto");
  });

  it("starts with no fade and no title, before anything scrolled", () => {
    const html = render({ title: "Office", heading: { current: null } });
    expect(html).toMatch(
      /<div aria-hidden="true" data-off="" class="edge-fade"/,
    );
    expect(html).not.toContain("Office");
  });

  it("shows a title with no heading to wait for", () => {
    expect(render({ title: "Office" })).toMatch(
      /data-bar-title=""[^>]*>Office</,
    );
  });

  it("keeps its end at the right without a start", () => {
    expect(render()).toMatch(/flex-1 justify-center"><\/div><i><\/i><\/div>/);
  });

  it("passes its other props on", () => {
    expect(
      render({ "data-group-phone-bar": "x" } as Parameters<typeof render>[0]),
    ).toContain('data-group-phone-bar="x"');
  });
});
