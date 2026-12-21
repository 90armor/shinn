import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Tabs, type TabsProps } from "./Tabs";

const TABS: TabsProps["tabs"] = [
  { id: "expenses", label: "Expenses", count: 3, panel: "Expense list" },
  { id: "members", label: "Members", count: 4, panel: "Member list" },
  { id: "payments", label: "Payments", panel: "Payment list" },
];

// Server-render to an HTML string: runs in the node test environment, no jsdom.
// Keyboard and click handling run in the browser only: covered in E2E.
function render(props: Partial<TabsProps> = {}): string {
  return renderToStaticMarkup(
    createElement(Tabs, { label: "Group details", tabs: TABS, ...props }),
  );
}

/** Attributes of every element with the given role, in document order. */
function elementsWithRole(html: string, role: string): string[] {
  return [...html.matchAll(new RegExp(`<[^>]*role="${role}"[^>]*>`, "g"))].map(
    (m) => m[0],
  );
}

const attr = (tag: string, name: string): string | undefined =>
  tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

describe("Tabs", () => {
  it("renders one named tablist with a tab button per item", () => {
    const html = render();
    const lists = elementsWithRole(html, "tablist");
    expect(lists).toHaveLength(1);
    expect(attr(lists[0], "aria-label")).toBe("Group details");
    const tabs = elementsWithRole(html, "tab");
    expect(tabs).toHaveLength(3);
    for (const tab of tabs) {
      expect(tab).toMatch(/^<button type="button"/);
    }
  });

  // Guards the markup only; e2e/phoneLayout.spec.ts proves the layout at
  // 320px, 360px and 375px (one row, sideways scroll only under 360px).
  it("lays the tabs out in one row that slides sideways, with a line under it", () => {
    const html = render();
    const list = elementsWithRole(html, "tablist")[0];
    expect(attr(list, "class")?.split(" ")).toEqual(
      expect.arrayContaining(["flex", "min-w-max", "sm:w-max"]),
    );
    // The scroller wraps the tablist: it has the line and the sideways scroll.
    const scroller = html.match(/<div class="([^"]*)"><div[^>]*role="tablist"/);
    expect(scroller?.[1].split(" ")).toEqual(
      expect.arrayContaining(["overflow-x-auto", "border-b", "border-border"]),
    );
  });

  it("shows the count after the label, and no count when none is given", () => {
    const html = render();
    const texts = [
      ...html.matchAll(/<button[^>]*role="tab"[^>]*>([\s\S]*?)<\/button>/g),
    ].map((m) =>
      m[1]
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    );
    expect(texts).toEqual(["Expenses 3", "Members 4", "Payments"]);
  });

  it("opens the first tab by default: selected, focusable, its panel shown", () => {
    const html = render();
    const tabs = elementsWithRole(html, "tab");
    expect(tabs.map((t) => attr(t, "aria-selected"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    // Roving tabindex: only the open tab is in the Tab order.
    expect(tabs.map((t) => attr(t, "tabindex"))).toEqual(["0", "-1", "-1"]);
    const panels = elementsWithRole(html, "tabpanel");
    expect(panels).toHaveLength(3);
    expect(panels.map((p) => /\shidden=""/.test(p))).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("opens defaultTab instead when given", () => {
    const html = render({ defaultTab: "members" });
    const tabs = elementsWithRole(html, "tab");
    expect(tabs.map((t) => attr(t, "aria-selected"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    const panels = elementsWithRole(html, "tabpanel");
    expect(panels.map((p) => /\shidden=""/.test(p))).toEqual([
      true,
      false,
      true,
    ]);
  });

  // Underline tabs (A+B): ink, semibold and a primary bar; no segment fill.
  it("marks the open tab by ink text and a primary bar, not a segment fill", () => {
    const tab = elementsWithRole(render(), "tab")[0];
    const value = (attr(tab, "class") ?? "").split(" ");
    expect(value).toEqual(
      expect.arrayContaining([
        "aria-selected:text-ink",
        "aria-selected:font-semibold",
        "aria-selected:shadow-[inset_0_-2px_0_var(--color-primary)]",
      ]),
    );
    expect(value.filter((c) => c.includes("bg-segment"))).toEqual([]);
  });

  it("shows each count in a round field badge, ink and bold on the open tab", () => {
    const badges = [
      ...render().matchAll(/<span class="([^"]*)">(\d+)<\/span>/g),
    ];
    expect(badges.map((m) => m[2])).toEqual(["3", "4"]);
    for (const [, classes] of badges) {
      expect(classes.split(" ")).toEqual(
        expect.arrayContaining([
          "rounded-full",
          "bg-field",
          "text-muted",
          "group-aria-selected:text-ink",
          "group-aria-selected:font-semibold",
        ]),
      );
      expect(classes).not.toContain("primary");
    }
  });

  it("falls back to the first tab for an unknown defaultTab", () => {
    const tabs = elementsWithRole(render({ defaultTab: "nope" }), "tab");
    expect(attr(tabs[0], "aria-selected")).toBe("true");
  });

  it("links each tab and panel both ways, with unique ids", () => {
    const html = render();
    const tabs = elementsWithRole(html, "tab");
    const panels = elementsWithRole(html, "tabpanel");
    tabs.forEach((tab, i) => {
      expect(attr(tab, "aria-controls")).toBe(attr(panels[i], "id"));
      expect(attr(panels[i], "aria-labelledby")).toBe(attr(tab, "id"));
    });
    const ids = [...tabs, ...panels].map((t) => attr(t, "id"));
    expect(new Set(ids).size).toBe(6);
  });

  it("keeps every panel rendered (hidden ones too), so their forms keep state", () => {
    const html = render();
    expect(html).toContain("Expense list");
    expect(html).toContain("Member list");
    expect(html).toContain("Payment list");
  });
});
