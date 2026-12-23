import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import NewGroupPage from "./page";

// A guard: the page once said "Step 1 of 2", with no second step anywhere.
describe("New group page", () => {
  it("has its heading and counts no steps", () => {
    const html = renderToStaticMarkup(NewGroupPage());
    expect(html).toMatch(/<h1[^>]*>New group<\/h1>/);
    expect(html).not.toMatch(/Step \d/);
  });

  it("does not mention the name's length limit", () => {
    const html = renderToStaticMarkup(NewGroupPage());
    expect(html).not.toMatch(/Up to \d+ characters/);
  });
});
