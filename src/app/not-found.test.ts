import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import NotFound from "./not-found";

describe("not-found page", () => {
  const html = renderToStaticMarkup(NotFound());

  it("says the page was not found under a decorative 404, with no card", () => {
    expect(html).toMatch(/<p aria-hidden="true"[^>]*>404<\/p>/);
    expect(html).toMatch(/<h1[^>]*>Page not found<\/h1>/);
    expect(html).not.toContain("shadow-card");
  });

  it("offers Go to your groups (primary) and New group (secondary, with a plus)", () => {
    expect(html).toMatch(
      /<a class="[^"]*bg-primary[^"]*" href="\/">Go to your groups<\/a>/,
    );
    expect(html).toMatch(
      /<a class="[^"]*bg-button[^"]*" href="\/groups\/new"><svg aria-hidden="true"(?:(?!<\/svg>).)*<\/svg>New group<\/a>/,
    );
    // Stacked full width on phones, side by side from sm.
    expect(html).toContain("flex w-full flex-col gap-3 sm:w-auto sm:flex-row");
  });
});

describe("not-found metadata", () => {
  it("names the tab like the heading", async () => {
    const { metadata } = await import("./not-found");
    expect(metadata.title).toBe("Page not found");
  });
});
