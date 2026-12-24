import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ActivitySection,
  NO_ACTIVITY_TEXT,
  type ActivitySectionProps,
} from "./ActivitySection";
import type { Activity, ActivityPage } from "./service";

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

function render({
  activities = [ADDED, CREATED],
  hasOlder = false,
  ...props
}: Partial<ActivitySectionProps & ActivityPage> = {}) {
  return renderToStaticMarkup(
    createElement(ActivitySection, {
      groupId: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f",
      latest: { activities, hasOlder },
      currency: "MMK",
      now: NOW,
      ...props,
    }),
  );
}

describe("ActivitySection", () => {
  it("has no heading of its own (its tab names it)", () => {
    expect(render().replace(/<dialog[\s\S]*?<\/dialog>/g, "")).not.toContain(
      "<h2",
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

  it("puts the entries under day headings, as the Expenses list does", () => {
    const sections = render().match(/<section[\s\S]*?<\/section>/g) ?? [];
    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatch(
      /<h3[^>]*><time dateTime="2026-11-30">Mon 30 Nov<\/time><\/h3>/,
    );
    expect(sections[0]).toContain("Added member Aung");
    expect(sections[1]).toMatch(
      /<h3[^>]*><time dateTime="2026-11-20">Fri 20 Nov<\/time><\/h3>/,
    );
    expect(sections[1]).toContain("Created the group “Trip”");
  });

  // Class check only: it proves the classes are rendered, not the layout.
  it("keeps the time in its own right column, so a long line wraps under itself", () => {
    const item = render().match(/<li[^>]*>/)?.[0] ?? "";
    expect(item).toMatch(/\bgrid\b/);
    expect(item).toContain("grid-cols-[minmax(0,1fr)_auto]");
    expect(item).toMatch(/\bitems-baseline\b/);
    expect(item).not.toMatch(/\bflex-wrap\b/);
  });

  it("puts the exact UTC instant on <time> for machines and hover", () => {
    const html = render();
    expect(html).toContain(
      '<time dateTime="2026-11-30T09:55:00.000Z" title="2026-11-30T09:55:00.000Z"',
    );
  });

  it("has Show older only when there are older entries", () => {
    expect(render({ hasOlder: true })).toMatch(
      /<button[^>]*>Show older<\/button>/,
    );
    expect(render()).not.toContain("<button");
  });

  it("lists what an edit changed under its line, the old value muted", () => {
    const html = render({
      activities: [
        {
          ...ADDED,
          entry: {
            kind: "expense.updated",
            data: {
              description: "Dinner",
              amount: "50000",
              payer: "Aung",
              participantCount: 3,
              before: { description: "Dinner", amount: "50000" },
              changes: { payer: { from: "Su", to: "Aung" } },
            },
          },
        },
      ],
    });
    expect(html).toContain("Edited expense “Dinner”</span>");
    expect(html).toMatch(
      /<dt[^>]*>Paid by<\/dt><dd[^>]*><span class="text-muted">Su → <\/span>Aung<\/dd>/,
    );
    expect(render()).not.toContain("<dl");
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
