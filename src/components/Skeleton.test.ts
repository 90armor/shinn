import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skeleton } from "./Skeleton";

const render = (props: Parameters<typeof Skeleton>[0]) =>
  renderToStaticMarkup(createElement(Skeleton, props));

describe("Skeleton", () => {
  it("is a hidden grey block that pulses only when motion is allowed", () => {
    expect(render({ className: "h-4 w-40" })).toBe(
      '<div aria-hidden="true" class="bg-border motion-safe:animate-pulse rounded-md h-4 w-40"></div>',
    );
  });

  // One rounding class only: cx does not merge Tailwind classes.
  it("is a circle with round, never also rounded-md", () => {
    const html = render({ round: true, className: "size-8" });
    expect(html).toContain("rounded-full");
    expect(html).not.toContain("rounded-md");
  });
});
