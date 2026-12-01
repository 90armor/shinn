import { describe, expect, it } from "vitest";
import { metadata } from "./layout";

// Privacy guard, not page logic: group pages hold user data and the link is
// the only access control, so no search engine may index or follow them
// (docs/decisions.md › Page titles and noindex). Set once here for every
// /groups/* route; the pages set only their title, and metadata merges by key.
describe("/groups layout", () => {
  it("tells search engines not to index or follow group pages", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("leaves the title to the pages", () => {
    expect(metadata.title).toBeUndefined();
  });
});
