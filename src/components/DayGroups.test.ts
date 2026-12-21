import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayGroups, type DayGroupsProps } from "./DayGroups";

const items: DayGroupsProps["items"] = [
  { key: "a", instant: "2026-12-21T09:00:00.000Z", content: "Paid A" },
  { key: "b", instant: "2026-12-21T01:00:00.000Z", content: "Paid B" },
  { key: "c", instant: "2026-12-18T23:30:00.000Z", content: "Paid C" },
];

// Server render: the browser's time zone and today are not known yet, so the
// days are UTC and the headings the plain short date (the browser renders
// again with its own days and "Today" / "Yesterday").
function render(props: Partial<DayGroupsProps> = {}): string {
  return renderToStaticMarkup(createElement(DayGroups, { items, ...props }));
}

describe("DayGroups", () => {
  it("puts the rows of one day under one heading, as the Expenses list does", () => {
    const sections = render().match(/<section[\s\S]*?<\/section>/g) ?? [];
    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatch(
      /^<section class="flex flex-col gap-1"><h3 class="text-sm font-semibold text-muted"><time dateTime="2026-12-21">Mon 21 Dec<\/time><\/h3><ul class="flex flex-col divide-y divide-border">/,
    );
    expect(sections[0]?.match(/<li/g)).toHaveLength(2);
    expect(sections[0]).toContain("Paid A");
    expect(sections[0]).toContain("Paid B");
    expect(sections[1]).toContain(
      '<time dateTime="2026-12-18">Fri 18 Dec</time>',
    );
    expect(sections[1]).toContain("Paid C");
  });

  it("gives each row the item class", () => {
    expect(render({ itemClassName: "py-1" })).toContain(
      '<li class="py-1">Paid A</li>',
    );
  });
});
