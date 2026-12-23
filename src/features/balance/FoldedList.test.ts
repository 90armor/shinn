import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FoldedList, shownCount } from "./FoldedList";

describe("shownCount", () => {
  it.each([
    [0, false, 0],
    [3, false, 3],
    // Hiding one line saves nothing: the button takes its room.
    [4, false, 4],
    [5, false, 3],
    [30, false, 3],
    [9, true, 9],
  ])("%i lines, expanded %s: shows %i", (total, expanded, shown) => {
    expect(shownCount(total, expanded)).toBe(shown);
  });
});

// The first render only; opening and folding are browser behaviour
// (e2e/phoneLayout.spec.ts).
describe("FoldedList", () => {
  const render = (count: number) =>
    renderToStaticMarkup(
      createElement(FoldedList, {
        label: "Payments",
        rows: Array.from({ length: count }, (_, i) => ({
          key: `k-${i}`,
          content: `Line ${i + 1}`,
        })),
      }),
    );
  const items = (html: string) =>
    [...html.matchAll(/<li([^>]*)>([^<]*)<\/li>/g)].map(([, attrs, text]) => ({
      text,
      hidden: / hidden=""/.test(attrs),
    }));

  it("shows the first 3 of 9 lines and a Show all button for the list", () => {
    const html = render(9);
    expect(
      items(html)
        .filter((item) => !item.hidden)
        .map((item) => item.text),
    ).toEqual(["Line 1", "Line 2", "Line 3"]);
    const button = html.match(/<button[^>]*>Show all 9<\/button>/)?.[0];
    const id = html.match(/<ul [^>]*id="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(button).toContain(`aria-controls="${id}"`);
  });

  it("keeps the folded lines rendered, so one that is saving keeps its state", () => {
    expect(items(render(9))).toHaveLength(9);
  });

  it("shows 4 lines whole, with no button", () => {
    const html = render(4);
    expect(items(html).filter((item) => item.hidden)).toEqual([]);
    expect(html).not.toContain("<button");
  });

  it("draws a line under the last row only when the button follows it", () => {
    expect(render(4)).toContain("last:border-b-0");
    expect(render(5)).not.toContain("last:border-b-0");
  });
});
