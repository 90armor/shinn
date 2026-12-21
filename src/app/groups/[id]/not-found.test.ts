import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GroupNotFound from "./not-found";

// A missing or malformed group link: the heading matches the tab title
// ("Group not found", groupTitle.ts), unlike other bad addresses.
describe("group not-found page", () => {
  const html = renderToStaticMarkup(GroupNotFound());

  it("says the group was not found under a decorative 404", () => {
    expect(html).toMatch(/<p aria-hidden="true"[^>]*>404<\/p>/);
    expect(html).toMatch(/<h1[^>]*>Group not found<\/h1>/);
    expect(html).toContain(
      "This link doesn&#x27;t open a group. Check that the whole link was copied, or ask for it again.",
    );
  });

  it("offers Go to your groups and New group, like the other 404", () => {
    expect(html).toContain('href="/">Go to your groups</a>');
    expect(html).toMatch(/href="\/groups\/new">.*New group<\/a>/);
  });
});
