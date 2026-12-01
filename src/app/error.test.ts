import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ErrorPage from "./error";

describe("error page", () => {
  it("shows a generic message, never the error's own text", () => {
    const html = renderToStaticMarkup(
      createElement(ErrorPage, {
        error: new Error("SQLITE_BUSY: database is locked"),
        retry: () => {},
      }),
    );
    expect(html).toMatch(/<h1[^>]*>Something went wrong<\/h1>/);
    expect(html).not.toContain("SQLITE");
  });

  it("offers Try again and a link home", () => {
    const html = renderToStaticMarkup(
      createElement(ErrorPage, { error: new Error("x"), retry: () => {} }),
    );
    expect(html).toMatch(/<button type="button"[^>]*>Try again<\/button>/);
    expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Go to the home page<\/a>/);
  });
});
