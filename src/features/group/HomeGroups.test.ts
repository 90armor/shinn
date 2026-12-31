import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CURRENCY_CODES } from "@/lib/currency";
import { HomeGroups, HomeGroupsView } from "./HomeGroups";

const TRIP = {
  id: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b",
  name: "Trip to Bagan",
};
const HOUSE = { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "အိမ်စရိတ်" };

const view = (
  groups: Parameters<typeof HomeGroupsView>[0]["groups"],
  overview: Parameters<typeof HomeGroupsView>[0]["overview"] = {},
  expanded = false,
) =>
  renderToStaticMarkup(
    createElement(HomeGroupsView, {
      groups,
      overview,
      expanded,
      onExpandedChange: () => {},
    }),
  );

/** Groups 1 to `count`, in order. */
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `6f1c2b3a-4d5e-4f60-8a7b-${String(i + 1).padStart(12, "0")}`,
    name: `Group ${i + 1}`,
  }));

describe("HomeGroupsView with groups", () => {
  it("lists each group as a link to its page, in order, under the h1 Your groups", () => {
    const html = view([TRIP, HOUSE]);
    expect(html).toMatch(
      /<section aria-labelledby="home-groups-heading"[^>]*>[\s\S]*<h1 id="home-groups-heading"[^>]*>Your groups<\/h1>/,
    );
    expect(html).toContain(">2 groups on this device<");
    const links = [
      ...html.matchAll(
        /<a [^>]*href="(\/groups\/[0-9a-f-]{36})"[^>]*>([\s\S]*?)<\/a>/g,
      ),
    ];
    expect(links.map((m) => m[1])).toEqual([
      `/groups/${TRIP.id}`,
      `/groups/${HOUSE.id}`,
    ]);
    // The initials tile (aria-hidden), then the name in its own wrapping span.
    expect(links[0][2]).toMatch(
      /<span aria-hidden="true"[^>]*>TB<\/span><span class="[^"]*min-w-0[^"]*break-words[^"]*">Trip to Bagan<\/span>/,
    );
    expect(links[1][2]).toContain(">အိမ်စရိတ်</span>");
  });

  it("stops a long name at 2 lines (tall enough for Burmese) with the full name on hover, the day on its first line", () => {
    const updatedAt = new Date(2026, 11, 10, 10, 0).toISOString();
    const html = view([{ ...TRIP, updatedAt }]);
    const link =
      html.match(new RegExp(`<a [^>]*href="/groups/${TRIP.id}"[^>]*>`))?.[0] ??
      "";
    expect(link).toContain(`title="${TRIP.name}"`);
    expect(html).toMatch(
      /<span class="[^"]*\bline-clamp-2\b[^"]*\bself-baseline\b[^"]*\bleading-7\b[^"]*">Trip to Bagan<\/span>/,
    );
    expect(html).toMatch(
      /<span class="[^"]*\bself-baseline\b[^"]*"><time dateTime=/,
    );
  });

  it("says 1 group for one", () => {
    expect(view([TRIP])).toContain(">1 group on this device<");
  });

  it("shows the last-updated day only for a group that has one", () => {
    const updatedAt = new Date(2026, 11, 10, 10, 0).toISOString();
    const html = view([{ ...TRIP, updatedAt }, HOUSE]);
    expect(html).toMatch(
      new RegExp(`<time dateTime="${updatedAt}"[^>]*>Thu 10 Dec</time>`),
    );
    expect(html.match(/<time /g)).toHaveLength(1);
  });

  it("adds the summary line and status pill once the overview has the group", () => {
    const html = view([TRIP, HOUSE], {
      [TRIP.id]: {
        summary: "USD · 3 members · 30.00 spent",
        status: "settle",
        toSettle: 2,
        standings: {},
      },
    });
    expect(html).toContain(">USD · 3 members · 30.00 spent<");
    expect(html).toMatch(/text-owe[^"]*"[^>]*>[\s\S]*?2 to settle<\/span>/);
    expect(html.match(/to settle|Settled up|No expenses yet/g)).toHaveLength(1);
  });

  it.each([
    ["settle", 1, "1 to settle", "bg-owe-subtle text-owe", true],
    ["settled", 0, "Settled up", "bg-owed-subtle text-owed", true],
    ["empty", 0, "No expenses yet", "bg-field text-muted", false],
  ] as const)(
    "draws the %s pill in its colours, with its words",
    (status, toSettle, label, tone, dot) => {
      const html = view([TRIP], {
        [TRIP.id]: {
          summary: "MMK · 2 members",
          status,
          toSettle,
          standings: {},
        },
      });
      // The pill: rounded-full with padding (the dot inside has none).
      const pill = html.match(
        new RegExp(
          `<span class="([^"]*rounded-full[^"]*px-2\\.5[^"]*)">([\\s\\S]*?)${label}</span>`,
        ),
      );
      expect(pill).not.toBeNull();
      expect(pill![1].split(" ")).toEqual(
        expect.arrayContaining(tone.split(" ")),
      );
      // The dot is decoration on settle and settled only.
      expect(pill![2].includes('aria-hidden="true"')).toBe(dot);
    },
  );

  it("shows your own amount in a group where you said who you are", () => {
    const SU = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
    const overview = {
      summary: "USD · 3 members · 30.00 spent",
      status: "settle",
      toSettle: 2,
      standings: {
        [SU]: { status: "settled", label: "You get back 20.00 USD" },
      },
    } as const;
    const html = view([{ ...TRIP, me: SU }, HOUSE], {
      [TRIP.id]: overview,
      [HOUSE.id]: overview,
    });
    expect(html).toMatch(
      /bg-owed-subtle text-owed[^"]*"[^>]*><span[^>]*><\/span>[^<]*You get back 20\.00 USD</,
    );
    // The other group has no answer.
    expect(html.match(/2 to settle/g)).toHaveLength(1);
  });

  it("spans the tile over the summary rows only when there is an overview", () => {
    const tile = (html: string) =>
      html.match(/<span aria-hidden="true" class="([^"]*)">TB<\/span>/)![1];
    expect(tile(view([TRIP]))).not.toContain("row-span");
    const withOverview = tile(
      view([TRIP], {
        [TRIP.id]: {
          summary: "MMK · 2 members",
          status: "empty",
          toSettle: 0,
          standings: {},
        },
      }),
    ).split(" ");
    expect(withOverview).toEqual(
      expect.arrayContaining(["row-span-3", "sm:row-span-2"]),
    );
  });

  it("has a New group bar for phones only, and the note", () => {
    const html = view([TRIP]);
    const bar = html.match(
      /<div (?:data-bottom-bar="" )?class="([^"]*)"><a [^>]*href="\/groups\/new"[^>]*><svg aria-hidden="true"(?:(?!<\/svg>).)*<\/svg>New group<\/a><\/div>/g,
    );
    // Two New group links: the header's (from md) and the bar's (below md).
    expect(bar).toHaveLength(2);
    const barClass = bar![1].match(/class="([^"]*)"/)![1].split(" ");
    expect(barClass).toEqual(
      expect.arrayContaining(["fixed", "bottom-(--bottom-gap)", "md:hidden"]),
    );
    expect(html).toContain(
      "This list is only in this browser and can be cleared. Keep each group&#x27;s link in your chat.",
    );
  });
});

describe("HomeGroupsView where signing in is on", () => {
  type Props = Parameters<typeof HomeGroupsView>[0];
  const render = (props: Pick<Props, "groups" | "account" | "arriving">) =>
    renderToStaticMarkup(
      createElement(HomeGroupsView, {
        overview: {},
        expanded: false,
        onExpandedChange: () => {},
        ...props,
      }),
    );
  const OUT = { enabled: true, account: null };
  const IN = { enabled: true, account: { name: "Su Myat", email: null } };

  it("offers it on a phone in place of the note, and counts this device's groups", () => {
    const html = render({ groups: [TRIP], account: OUT });
    expect(html).toContain(">1 group on this device<");
    expect(html).toMatch(/<div class="[^"]*md:hidden[^"]*"><div[^>]*><h2/);
    expect(html).toContain("Sign in to see it on every device.");
    expect(html).not.toContain("can be cleared");
  });

  it("says the groups are in the account, with no offer and no note", () => {
    const html = render({ groups: [TRIP, HOUSE], account: IN });
    expect(html).toContain(">2 groups in your account<");
    expect(html).not.toContain("Sign in");
    expect(html).not.toContain("only in this browser");
  });

  it("asks a first visitor if they used Shinn before, unless signed in or it is off", () => {
    expect(render({ groups: [], account: OUT })).toContain(
      "Used Shinn before?",
    );
    for (const account of [IN, { enabled: false, account: null }, undefined])
      expect(render({ groups: [], account })).not.toContain("Sign in");
  });

  it("waits for the account's groups after signing in, instead of welcoming", () => {
    const html = render({ groups: [], account: OUT, arriving: true });
    expect(html).toMatch(/<p role="status"[^>]*>Getting your groups…<\/p>/);
    expect(html).not.toContain("Create a group");
    expect(render({ groups: [TRIP], arriving: true })).toContain("1 group");
  });
});

describe("HomeGroupsView with many groups", () => {
  const rows = (html: string) => html.match(/<li /g)?.length;

  it("shows 10 of 12 and Show all 12, and still counts them all", () => {
    const html = view(many(12));
    expect(rows(html)).toBe(10);
    expect(html).toMatch(
      /<button[^>]*aria-controls="home-groups-list"[^>]*>Show all 12<\/button>/,
    );
    expect(html).toContain('<ul id="home-groups-list"');
    expect(html).toContain(">12 groups on this device<");
  });

  it("shows all of them and Show fewer when expanded", () => {
    const html = view(many(12), {}, true);
    expect(rows(html)).toBe(12);
    expect(html).toContain(">Show fewer</button>");
  });

  it("shows 11 with no button", () => {
    const html = view(many(11));
    expect(rows(html)).toBe(11);
    expect(html).not.toContain("<button");
  });
});

describe("HomeGroupsView first visit", () => {
  it("shows the welcome, the example group, three steps and Create a group with no groups", () => {
    const html = view([]);
    expect(html).toMatch(
      /<h1[^>]*>Split group costs and see who pays whom<\/h1>/,
    );
    expect(html).not.toContain("Your groups");
    // The example's 2 expenses and 2 payments, then the steps.
    expect(html.match(/<li/g)).toHaveLength(4 + 3);
    expect(html).toMatch(
      /Bagan trip[\s\S]*Create a group<[\s\S]*Add expenses<[\s\S]*Settle up</,
    );
    expect(html).toMatch(
      /<a [^>]*href="\/groups\/new"[^>]*>Create a group<\/a>/,
    );
  });
});

describe("HomeGroupsView first visit wording", () => {
  // "and more" stood for one more currency, KHR.
  it("names every currency there is", () => {
    expect(view([])).toContain(`${CURRENCY_CODES.join(", ")}</span>`);
    expect(view([])).not.toContain("and more");
  });

  // The balance is worked out greedily, so not always the fewest.
  it("does not promise the fewest payments", () => {
    expect(view([])).toContain("Shinn works out a short list of payments.");
    expect(view([])).not.toContain("fewest");
  });
});

describe("HomeGroupsView About link", () => {
  it.each([
    ["with groups", [TRIP]],
    ["on the first visit", []],
  ])("is there %s", (_, groups) => {
    expect(view(groups)).toMatch(/<a [^>]*href="\/about"/);
  });
});

describe("HomeGroupsView before storage is read", () => {
  it("renders nothing", () => {
    expect(view(null)).toBe("");
  });
});

describe("HomeGroups", () => {
  // localStorage exists only in the browser: the server render (and so the
  // hydration render) shows neither the list nor the first visit.
  it("renders nothing on the server", () => {
    expect(renderToStaticMarkup(createElement(HomeGroups))).toBe("");
  });
});
