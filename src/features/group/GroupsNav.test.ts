import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  GroupsNavShell,
  hidePhoneBarCss,
  NavContent,
  type NavContentProps,
} from "./GroupsNav";

const TRIP = {
  id: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b",
  name: "Trip to Bagan",
};
const HOUSE = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "အိမ်စရိတ်" };

const NOTE =
  "This list is only in this browser and can be cleared. Keep each group&#x27;s link in your chat.";

/** Groups 1 to `count`, in order. */
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `6f1c2b3a-4d5e-4f60-8a7b-${String(i + 1).padStart(12, "0")}`,
    name: `Group ${i + 1}`,
  }));

// Only the pure part: GroupsNav itself reads localStorage and the pathname
// (hooks), which E2E covers.
function render(props: Partial<NavContentProps> = {}): string {
  return renderToStaticMarkup(
    createElement(NavContent, { groups: [], currentId: null, ...props }),
  );
}

/** Every <a> as [href, aria-current or null, its text with tags stripped]. */
function links(html: string): [string, string | null, string][] {
  return [...html.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)].map((m) => [
    /href="([^"]+)"/.exec(m[1])?.[1] ?? "",
    /aria-current="([^"]+)"/.exec(m[1])?.[1] ?? null,
    m[2].replace(/<[^>]+>/g, ""),
  ]);
}

describe("NavContent", () => {
  it("is a nav named Groups with the logo link home and a New group link", () => {
    const html = render();
    expect(html).toMatch(/^<nav[^>]* aria-label="Groups"/);
    // Attribute order is next/link's, so each attribute is matched on its own.
    const home = html.match(/<a [^>]*href="\/"[^>]*>/)?.[0] ?? "";
    expect(home).toContain('aria-label="Shinn home"');
    expect(links(html)).toContainEqual(["/groups/new", null, "New group"]);
    // The plus is a decorative icon: the link's accessible name is "New group".
    expect(html).toMatch(
      /href="\/groups\/new"[^>]*><svg aria-hidden="true"[^>]*><path d="M10 4.5v11M4.5 10h11"/,
    );
  });

  it("lists the groups as links to their pages, in order, under Your groups", () => {
    const html = render({ groups: [TRIP, HOUSE] });
    expect(html).toMatch(/<h2[^>]*>Your groups<\/h2>/);
    const groupLinks = links(html).filter(([href]) =>
      /^\/groups\/[0-9a-f-]{36}$/.test(href),
    );
    expect(groupLinks.map(([href, , text]) => [href, text])).toEqual([
      [`/groups/${TRIP.id}`, TRIP.name],
      [`/groups/${HOUSE.id}`, HOUSE.name],
    ]);
    // Long names wrap, at most 2 lines with "…"; the full name on hover.
    expect(html).toContain(
      `<span class="line-clamp-2 leading-7 break-words">${TRIP.name}</span>`,
    );
    const link =
      html.match(new RegExp(`<a [^>]*href="/groups/${TRIP.id}"[^>]*>`))?.[0] ??
      "";
    expect(link).toContain(`title="${TRIP.name}"`);
    // The time goes under the name, which gets the row's whole width.
    expect(link).toMatch(/\bflex-col\b/);
  });

  it("shows each group's last-updated day under its name, as a <time>", () => {
    const updatedAt = new Date(2026, 11, 10, 10, 0).toISOString();
    const html = render({ groups: [{ ...TRIP, updatedAt }, HOUSE] });
    expect(html).toContain(
      `<span class="line-clamp-2 leading-7 break-words">${TRIP.name}</span><time dateTime="${updatedAt}"`,
    );
    expect(html).toMatch(/<time [^>]*>Thu 10 Dec<\/time><\/a>/);
    // No time yet (an older list): just the name.
    expect(html.match(/<time /g)).toHaveLength(1);
  });

  it("marks only the open group as the current page", () => {
    const html = render({ groups: [TRIP, HOUSE], currentId: HOUSE.id });
    const current = links(html).filter(([, ariaCurrent]) => ariaCurrent);
    expect(current).toEqual([[`/groups/${HOUSE.id}`, "page", HOUSE.name]]);
  });

  it("shows 10 of 12 groups and Show all 12; 11 show with no button", () => {
    const html = render({ groups: many(12) });
    expect(html.match(/<li>/g)).toHaveLength(10);
    const listId = html.match(
      /<button[^>]*aria-controls="([^"]+)"[^>]*>Show all 12</,
    )?.[1];
    expect(html).toContain(`<ul id="${listId}"`);

    const eleven = render({ groups: many(11) });
    expect(eleven.match(/<li>/g)).toHaveLength(11);
    expect(eleven).not.toContain("Show all");
  });

  it("keeps the open group in the list, marked, when it is not among the first 10", () => {
    const groups = many(23);
    const html = render({ groups, currentId: groups[19].id });
    expect(html.match(/<li>/g)).toHaveLength(11);
    expect(links(html).filter(([, ariaCurrent]) => ariaCurrent)).toEqual([
      [`/groups/${groups[19].id}`, "page", "Group 20"],
    ]);
    expect(html).toContain("Show all 23");
  });

  it("has the Theme choice just above the note", () => {
    const html = render({ groups: [TRIP] });
    const theme = html.search(/<span id="[^"]*"[^>]*>Theme<\/span>/);
    const note = html.indexOf("This list is only in this browser");
    expect(theme).toBeGreaterThan(-1);
    expect(theme).toBeLessThan(note);
  });

  it("ends with the About link, after the note", () => {
    const html = render({ groups: [TRIP] });
    expect(links(html).at(-1)).toEqual(["/about", null, "About and privacy"]);
    expect(html.indexOf('href="/about"')).toBeGreaterThan(
      html.indexOf("This list is only in this browser"),
    );
  });

  it("explains the list in a note under it", () => {
    expect(render({ groups: [TRIP] })).toContain(NOTE);
  });

  it("leaves out the heading, the list and its note when there are no groups", () => {
    const html = render({ groups: [] });
    expect(html).not.toContain("Your groups");
    expect(html).not.toContain("<ul");
    expect(html).not.toContain("This list is only in this browser");
  });

  describe("where signing in is on", () => {
    const OUT = { enabled: true, account: null };
    const IN = { enabled: true, account: { name: "Su Myat", email: null } };
    const OFFER = "Sign in to keep it on every device.";

    it("offers it in place of the note, above the Theme choice", () => {
      const html = render({ groups: [TRIP], account: OUT });
      expect(html).toContain(OFFER);
      expect(html).not.toContain(NOTE);
      expect(html.indexOf(">Sign in</button>")).toBeLessThan(
        html.indexOf(">Theme</span>"),
      );
    });

    it("shows who is signed in, with no offer and no note", () => {
      const html = render({ groups: [TRIP], account: IN });
      expect(html).toContain(">Su Myat</span>");
      expect(html).not.toContain("Sign in");
      expect(html).not.toContain("only in this browser");
    });

    it("with no groups asks only for those who had some, and nothing beside Home's own line", () => {
      const html = render({ groups: [], account: OUT });
      expect(html).toContain("Used Shinn before?");
      expect(html).not.toContain(OFFER);
      expect(
        render({ groups: [], account: OUT, newGroupOnPage: true }),
      ).not.toContain("Sign in");
    });

    it("says nothing of it where it is off", () => {
      const html = render({
        groups: [TRIP],
        account: { enabled: false, account: null },
      });
      expect(html).toContain(NOTE);
      expect(html).not.toContain("Sign in");
    });
  });

  it("leaves out New group only when there are no groups and the page has its own", () => {
    const hasNewGroup = (props: Partial<NavContentProps>) =>
      links(render(props)).some(([href]) => href === "/groups/new");
    expect(hasNewGroup({ groups: [], newGroupOnPage: true })).toBe(false);
    expect(hasNewGroup({ groups: [] })).toBe(true);
    expect(hasNewGroup({ groups: [TRIP], newGroupOnPage: true })).toBe(true);
  });

  // Else both would jump in for everyone who has groups.
  it("keeps New group and the note while the list is not read yet", () => {
    const html = render({ groups: null, newGroupOnPage: true });
    expect(links(html)).toContainEqual(["/groups/new", null, "New group"]);
    expect(html).toContain(NOTE);
    expect(html).not.toContain("Your groups");
  });
});

describe("hidePhoneBarCss", () => {
  const ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";

  it("hides the layout's phone bar only while this group's own bar is in the page", () => {
    expect(hidePhoneBarCss(ID)).toBe(
      `body:has([data-group-phone-bar="${ID}"]) [data-layout-phone-bar] { display: none; }`,
    );
  });

  it("is nothing off a group path", () => {
    expect(hidePhoneBarCss(null)).toBeNull();
  });
});

describe("GroupsNavShell", () => {
  it("has the sidebar's New group and note, as before the list is read", () => {
    const html = renderToStaticMarkup(createElement(GroupsNavShell));
    const sidebar = html.match(/<aside[\s\S]*?<\/aside>/)?.[0] ?? "";
    expect(links(sidebar)).toContainEqual(["/groups/new", null, "New group"]);
    expect(sidebar).toContain(NOTE);
  });

  // PR G: the phone bar's Menu is a ☰ icon alone, named "Menu".
  it("opens the Menu from a ☰ icon button named Menu, with a tooltip", () => {
    const html = renderToStaticMarkup(createElement(GroupsNavShell));
    const bar =
      html.match(/<header[^>]*data-layout-phone-bar[\s\S]*?<\/header>/)?.[0] ??
      "";
    expect(bar).toMatch(
      /<button type="button" class="[^"]*" aria-label="Menu" title="Menu"><svg aria-hidden="true"[^>]*><path d="M3.5 6h13M3.5 10h13M3.5 14h13"/,
    );
    expect(bar).not.toMatch(/>Menu</);
  });
});
