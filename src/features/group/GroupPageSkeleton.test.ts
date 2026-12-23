import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GroupPageSkeleton } from "./GroupPageSkeleton";

describe("GroupPageSkeleton", () => {
  const html = renderToStaticMarkup(createElement(GroupPageSkeleton));

  it("tells screen readers the group is loading; the grey blocks are hidden", () => {
    expect(html).toContain(
      '<p role="status" class="sr-only">Loading group…</p>',
    );
    const blocks =
      html.match(/<div aria-hidden="true" class="[^"]*bg-border[^"]*"/g) ?? [];
    expect(blocks.length).toBeGreaterThan(10);
  });

  it("uses the page's column, and pulses only when motion is allowed", () => {
    expect(html).toMatch(/^<div class="flex w-full max-w-2xl flex-col gap-7">/);
    expect(html).toContain("motion-safe:animate-pulse");
    expect(html).not.toMatch(/[" ]animate-pulse/);
  });

  it("has the You owe card, as tall as the real one, 16px over who pays whom", () => {
    expect(html).toMatch(
      /<div class="flex flex-col gap-4"><div class="flex min-h-18 [^"]*bg-surface/,
    );
  });

  it("has the card's two buttons only from md: below it they are in the bottom bar", () => {
    expect(html).toMatch(
      /<div class="[^"]*max-md:hidden[^"]*"><div [^>]*w-28[^>]*><\/div><div [^>]*w-36[^>]*><\/div><\/div>/,
    );
  });
});
