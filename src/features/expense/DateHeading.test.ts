import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateHeading } from "./DateHeading";

describe("DateHeading", () => {
  // The server has no browser today, so the first render is the plain day;
  // the browser's "Today · …" is checked in E2E (expense date).
  it("renders an h3 with the date as a <time>, the plain day on the server", () => {
    expect(
      renderToStaticMarkup(createElement(DateHeading, { date: "2026-12-14" })),
    ).toBe(
      '<h3 class="text-sm font-semibold text-muted"><time dateTime="2026-12-14">Mon 14 Dec</time></h3>',
    );
  });
});
