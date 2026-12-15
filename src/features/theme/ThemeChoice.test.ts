import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeChoice } from "./ThemeChoice";

// Server render, as before hydration: the theme lives on <html> (set by the
// inline script), which the server cannot see, so no button is pressed yet.
const html = renderToStaticMarkup(createElement(ThemeChoice));
const buttons = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)];

describe("ThemeChoice", () => {
  it("is a group labelled Theme", () => {
    const group = html.match(/<div role="group" aria-labelledby="([^"]+)"/);
    expect(group).not.toBeNull();
    expect(html).toContain(`<span id="${group?.[1]}"`);
    expect(html).toMatch(/>Theme<\/span>/);
  });

  it("has System, Light and Dark buttons in that order", () => {
    expect(buttons.map(([, , text]) => text)).toEqual([
      "System",
      "Light",
      "Dark",
    ]);
    for (const [, attrs] of buttons) expect(attrs).toContain('type="button"');
  });

  it("gives every button a 44px target and a focus ring", () => {
    expect(buttons).toHaveLength(3);
    for (const [, attrs] of buttons) {
      const classes = attrs.match(/class="([^"]*)"/)?.[1].split(" ") ?? [];
      expect(classes).toContain("min-h-11");
      expect(classes).toContain("focus-visible:outline-focus");
    }
  });

  it("presses no button before hydration", () => {
    expect(buttons).toHaveLength(3);
    for (const [, attrs] of buttons)
      expect(attrs).not.toContain("aria-pressed");
  });
});
