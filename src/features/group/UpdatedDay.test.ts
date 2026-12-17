import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UpdatedDay } from "./UpdatedDay";

describe("UpdatedDay", () => {
  it("shows the local time for an update today", () => {
    const updatedAt = new Date(Date.now() - 1000).toISOString();
    expect(
      renderToStaticMarkup(createElement(UpdatedDay, { updatedAt })),
    ).toMatch(/>\d{1,2}:\d{2} [AP]M<\/time>$/);
  });

  it("shows the local day as a <time> with the instant", () => {
    const updatedAt = new Date(2026, 11, 10, 0, 30).toISOString();
    expect(renderToStaticMarkup(createElement(UpdatedDay, { updatedAt }))).toBe(
      `<time dateTime="${updatedAt}" class="shrink-0 text-xs font-normal whitespace-nowrap text-muted">Thu 10 Dec</time>`,
    );
  });

  it("renders nothing when the time is not known yet", () => {
    expect(renderToStaticMarkup(createElement(UpdatedDay, {}))).toBe("");
  });
});
