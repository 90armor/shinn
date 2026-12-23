import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomeSwap } from "./HomeSwap";

const html = renderToStaticMarkup(createElement(HomeSwap));
const text = html.replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
const example = html.slice(0, html.indexOf("How it works"));

describe("HomeSwap", () => {
  it("shows the example first, marked Example, then the three steps", () => {
    const headings = [...html.matchAll(/<(h\d)[^>]*>([^<]*)<\/\1>/g)].map(
      ([, level, words]) => `${level} ${words}`,
    );
    expect(headings).toEqual([
      "h2 Bagan trip",
      "h3 2 payments settle everything",
      "h2 How it works",
    ]);
    expect(example).toContain(">Example</span>");
  });

  it("lists the example's expenses and who pays whom", () => {
    expect(example.match(/<li/g)).toHaveLength(4);
    expect(text).toContain("|Hotel|");
    expect(text).toContain("|Paid by Aung ·| |split 3 ways|90,000 |MMK|");
    expect(text).toContain("|Paid by Su ·| |split 3 ways|30,000 |MMK|");
    const plain = example
      .replace(
        /<span aria-hidden="true"[\s\S]*?<\/svg>[\s\S]*?<\/span><\/span>/g,
        "",
      )
      .replace(/<[^>]*>/g, "");
    expect(plain).toContain("Mya pays Aung 40,000 MMK");
    expect(plain).toContain("Su pays Aung 10,000 MMK");
  });

  it("keeps the three steps in order", () => {
    const steps = html.slice(html.indexOf("<ol"));
    expect(steps.match(/<li/g)).toHaveLength(3);
    expect(steps).toMatch(/Create a group[\s\S]*Add expenses[\s\S]*Settle up/);
  });

  // The example is a picture: one button in the whole block, the dots.
  it("has only the dots to press, named after what they show next", () => {
    expect(html).not.toMatch(/<(a|form|input)\b/);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*aria-label="Show how it works"/);
  });

  it("is no extra tab stop, and leaves both cards readable", () => {
    expect(html).toMatch(/tabindex="-1"/);
    expect(html).not.toContain("inert");
    expect(html).not.toMatch(/<(div|section|ul|ol)[^>]*aria-hidden/);
  });
});
