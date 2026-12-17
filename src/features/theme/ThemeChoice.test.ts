import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeChoice } from "./ThemeChoice";

// Server render, as before hydration: the theme lives on <html> (set by the
// inline script), which the server cannot see, so no segment is checked yet.
const html = renderToStaticMarkup(createElement(ThemeChoice));
const radios = html.match(/<input[^>]*>/g) ?? [];

describe("ThemeChoice", () => {
  it("is a radiogroup named Theme", () => {
    expect(html).toMatch(/^<fieldset[^>]*role="radiogroup"/);
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(html).toMatch(
      new RegExp(`<legend id="${labelledBy}"[^>]*>Theme</legend>`),
    );
  });

  it("has System, Light and Dark radios in that order, sharing one name", () => {
    expect(radios.map((r) => r.match(/value="([^"]+)"/)?.[1])).toEqual([
      "system",
      "light",
      "dark",
    ]);
    expect(
      [...html.matchAll(/<span[^>]*>(System|Light|Dark)<\/span>/g)].map(
        (m) => m[1],
      ),
    ).toEqual(["System", "Light", "Dark"]);
    const names = new Set(radios.map((r) => r.match(/name="([^"]+)"/)?.[1]));
    expect(names.size).toBe(1);
  });

  it("gives each copy its own radio name (sidebar and Menu drawer)", () => {
    const two = renderToStaticMarkup(
      createElement(
        "div",
        null,
        createElement(ThemeChoice),
        createElement(ThemeChoice),
      ),
    );
    const names = new Set(
      [...two.matchAll(/<input[^>]*name="([^"]+)"/g)].map((m) => m[1]),
    );
    expect(names.size).toBe(2);
  });

  it("checks no radio before hydration", () => {
    expect(radios).toHaveLength(3);
    for (const radio of radios) expect(radio).not.toContain("checked");
  });
});
