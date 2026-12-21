import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NotFoundView } from "./NotFoundView";

describe("NotFoundView", () => {
  const html = renderToStaticMarkup(
    createElement(
      NotFoundView,
      { title: "Group not found", text: "Check the link." },
      createElement("span", { id: "extra" }),
    ),
  );

  it("shows a decorative 404, the title as h1 and the text", () => {
    expect(html).toMatch(/<p aria-hidden="true"[^>]*>404<\/p>/);
    expect(html).toMatch(/<h1[^>]*>Group not found<\/h1>/);
    expect(html).toContain(">Check the link.</p>");
    expect(html).not.toContain("shadow-card");
  });

  it("puts the two ways on, stacked on phones, then its children", () => {
    expect(html).toContain("flex w-full flex-col gap-3 sm:w-auto sm:flex-row");
    expect(html).toMatch(
      /Go to your groups<\/a>.*New group<\/a><\/div><span id="extra"><\/span>/,
    );
  });
});
