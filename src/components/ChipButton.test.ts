import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChipButton } from "./ChipButton";

function render(props: Parameters<typeof ChipButton>[0]): string {
  return renderToStaticMarkup(createElement(ChipButton, props));
}

describe("ChipButton", () => {
  it("renders a type=button pill with its label", () => {
    const html = render({ children: "Aung" });
    expect(html).toMatch(
      /^<button type="button"[^>]*><span class="min-w-0 break-words">Aung<\/span><\/button>$/,
    );
    expect(html).toContain("rounded-full");
    expect(html).toContain("bg-field");
  });

  it("keeps a 44px hit area around the 32px chip", () => {
    const html = render({ children: "Aung" });
    expect(html).toContain("min-h-8");
    expect(html).toContain("before:-inset-y-1.5");
  });

  it("draws a dashed outline with primary text when dashed", () => {
    const html = render({ children: "+ Add member", dashed: true });
    expect(html).toContain("border-dashed");
    expect(html).toContain("text-primary");
    // Only a hover fill: no resting bg-field class.
    expect(html).not.toMatch(/[\s"]bg-field[\s"]/);
  });

  it("passes other props through", () => {
    const html = render({ children: "Aung", "aria-label": "Rename Aung" });
    expect(html).toContain('aria-label="Rename Aung"');
  });
});

describe("ChipButton long names", () => {
  it("puts the label in a min-w-0 break-words span so it can wrap", () => {
    expect(render({ children: "A".repeat(100) })).toContain(
      `<span class="min-w-0 break-words">${"A".repeat(100)}</span>`,
    );
  });
});

describe("ChipButton width", () => {
  it("is at least 44px wide, so a one-letter name keeps a 44px hit area", () => {
    const html = render({ children: "A" });
    expect(html).toContain("min-w-11");
    expect(html).toContain("justify-center");
  });
});
