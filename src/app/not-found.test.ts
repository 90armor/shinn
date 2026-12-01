import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import NotFound from "./not-found";

describe("not-found page", () => {
  it("says the page was not found and links home like a button", () => {
    const html = renderToStaticMarkup(NotFound());
    expect(html).toMatch(/<h1[^>]*>Page not found<\/h1>/);
    expect(html).toMatch(
      /<a class="[^"]*bg-primary[^"]*" href="\/">Go to the home page<\/a>/,
    );
  });
});
