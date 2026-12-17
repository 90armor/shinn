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
    // Long names wrap: the name is its own min-w-0 break-words element, since
    // bare text in the flex link would be an anonymous item at min-content.
    const links = [
      ...html.matchAll(
        /<a [^>]*href="([^"]+)"[^>]*><span class="[^"]*min-w-0[^"]*break-words[^"]*">([^<]+)<\/span><\/a>/g,
      ),
    ];
    expect(links.map((m) => [m[1], m[2]])).toEqual([
      [`/groups/${TRIP.id}`, TRIP.name],
      [`/groups/${HOUSE.id}`, HOUSE.name],
    ]);
  });

  it("shows the last-updated day under a group's name", () => {
    const updatedAt = new Date(2026, 11, 10, 10, 0).toISOString();
    const html = renderToStaticMarkup(
      createElement(RecentGroupsList, {
        groups: [{ ...TRIP, updatedAt }, HOUSE],
      }),
    );
    expect(html).toMatch(
      new RegExp(
        `${TRIP.name}</span><time dateTime="${updatedAt}"[^>]*>Thu 10 Dec</time></a>`,
      ),
    );
    expect(html.match(/<time /g)).toHaveLength(1);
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
