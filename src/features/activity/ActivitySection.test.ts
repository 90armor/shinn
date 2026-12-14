import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_LIMIT_TEXT,
  ActivitySection,
  NO_ACTIVITY_TEXT,
  type ActivitySectionProps,
} from "./ActivitySection";
import { ACTIVITY_LIST_LIMIT } from "./activityView";
import type { Activity } from "./service";

const NOW = new Date("2026-11-30T10:00:00.000Z");

const ADDED: Activity = {
  id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
  createdAt: new Date("2026-11-30T09:55:00.000Z"),
  entry: { kind: "member.added", data: { name: "Aung" } },
};
const CREATED: Activity = {
  id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
  createdAt: new Date("2026-11-20T08:00:00.000Z"),
  entry: { kind: "group.created", data: { name: "Trip" } },
};

function render(props: Partial<ActivitySectionProps> = {}) {
  return renderToStaticMarkup(
    createElement(ActivitySection, {
      activities: [ADDED, CREATED],
      currency: "MMK",
      now: NOW,
      ...props,
    }),
  );
}

describe("ActivitySection", () => {
  it("is a region named by its Activity heading", () => {
    const html = render();
    expect(html).toMatch(
      /<section aria-labelledby="activity-heading"[^>]*>[\s\S]*<h2 id="activity-heading"[^>]*>Activity<\/h2>/,
    );
  });

  it("shows the empty text and no list when there is no activity", () => {
    const html = render({ activities: [] });
    expect(NO_ACTIVITY_TEXT).toBe("No activity yet.");
    expect(html).toContain(NO_ACTIVITY_TEXT);
    expect(html).not.toContain("<ul");
  });

  it("lists entries in the given order with their text and relative time", () => {
    const html = render();
    const items = [...html.matchAll(/<li[\s\S]*?<\/li>/g)].map((m) => m[0]);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("Added member Aung");
    expect(items[0]).toContain(">5 min ago</time>");
    expect(items[1]).toContain("Created the group “Trip”");
    expect(items[1]).toContain(">20 Nov 2026</time>");
  });

  it("puts the exact UTC instant on <time> for machines and hover", () => {
    const html = render();
    expect(html).toContain(
      '<time dateTime="2026-11-30T09:55:00.000Z" title="2026-11-30T09:55:00.000Z"',
    );
  });

  it("says only the latest entries are shown when the list is full", () => {
    const full = Array.from({ length: ACTIVITY_LIST_LIMIT }, (_, i) => ({
      ...ADDED,
      id: `${i}`,
    }));
    expect(ACTIVITY_LIMIT_TEXT).toBe(
      `Showing the latest ${ACTIVITY_LIST_LIMIT} changes.`,
    );
    expect(render({ activities: full })).toContain(ACTIVITY_LIMIT_TEXT);
    expect(render()).not.toContain(ACTIVITY_LIMIT_TEXT);
  });

  it("wraps long names instead of overflowing", () => {
    const name = "x".repeat(100);
    const html = render({
      activities: [
        { ...ADDED, entry: { kind: "member.added", data: { name } } },
      ],
    });
    expect(html).toMatch(
      new RegExp(
        `<span class="[^"]*min-w-0 break-words[^"]*">Added member ${name}</span>`,
      ),
    );
  });
});
