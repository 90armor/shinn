import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Initials } from "./Initials";

describe("Initials", () => {
  it.each([
    ["owe", "bg-owe-subtle text-owe"],
    ["owed", "bg-owed-subtle text-owed"],
    ["neutral", "bg-field text-ink"],
  ] as const)("draws the %s tone with its tokens", (tone, classes) => {
    const html = renderToStaticMarkup(
      createElement(Initials, { name: "Min Thu", tone }),
    );
    expect(html).toMatch(
      new RegExp(`^<span class="[^"]*${classes}">MT</span>$`),
    );
  });
});
