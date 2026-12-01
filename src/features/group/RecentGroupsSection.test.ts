import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecentGroupsList, RecentGroupsSection } from "./RecentGroupsSection";

const TRIP = {
  id: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b",
  name: "Trip to Bagan",
};
const HOUSE = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "အိမ်စရိတ်" };

describe("RecentGroupsList", () => {
  it("lists each group as a link to its page, in order, under a heading", () => {
    const html = renderToStaticMarkup(
      createElement(RecentGroupsList, { groups: [TRIP, HOUSE] }),
    );
    expect(html).toMatch(/<h2[^>]*>Recent groups on this device<\/h2>/);
    const links = [
      ...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g),
    ];
    expect(links.map((m) => [m[1], m[2]])).toEqual([
      [`/groups/${TRIP.id}`, TRIP.name],
      [`/groups/${HOUSE.id}`, HOUSE.name],
    ]);
    // Long names wrap instead of widening the card.
    expect(html).toContain("break-words");
  });

  it("renders nothing for an empty list", () => {
    expect(
      renderToStaticMarkup(createElement(RecentGroupsList, { groups: [] })),
    ).toBe("");
  });
});

describe("RecentGroupsSection", () => {
  // localStorage exists only in the browser: the server render (and so the
  // hydration render) is empty, and the list appears after (E2E).
  it("renders nothing on the server", () => {
    expect(renderToStaticMarkup(createElement(RecentGroupsSection))).toBe("");
  });
});
