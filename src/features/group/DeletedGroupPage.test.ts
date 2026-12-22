import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeletedGroupPage } from "./DeletedGroupPage";
import { restoreUntilText } from "./RestoreUntil";

describe("DeletedGroupPage", () => {
  const html = renderToStaticMarkup(
    createElement(DeletedGroupPage, {
      groupId: "g1",
      restoreUntil: new Date("2026-12-29T05:00:00Z"),
    }),
  );

  it("says the group was deleted, with Restore group and the way home", () => {
    expect(html).toMatch(/<h1[^>]*>This group was deleted<\/h1>/);
    expect(html).toContain("Restore group</button>");
    expect(html).toContain('href="/">Go to your groups</a>');
  });

  // The server can't know the viewer's day.
  it("server-renders no day", () => {
    expect(html).toContain("kept for 7 days. You can restore it.");
  });

  it("names the day in the browser", () => {
    expect(restoreUntilText("Tue 29 Dec")).toBe(
      "You can restore it until Tue 29 Dec.",
    );
  });
});
