import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import * as Icons from "./Icons";

describe("Icons", () => {
  it.each(Object.entries(Icons))("%s is a decorative 20px icon", (_, Icon) => {
    const html = renderToStaticMarkup(createElement(Icon));
    expect(html).toMatch(/^<svg aria-hidden="true" viewBox="0 0 20 20"/);
  });
});
