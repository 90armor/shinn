import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GroupHeader } from "./GroupHeader";
import {
  GroupScreens,
  HomeCards,
  ScreenHeading,
  ScreensContext,
  useGroupScreen,
} from "./GroupScreens";

// Picking a tab is browser behaviour (e2e/bottomNav.spec.ts).
const CARDS = createElement(HomeCards, null, "cards");
const HEADING = createElement(ScreenHeading, {
  title: "Members",
  note: "3 people in this group",
});

function Open() {
  const { tab, home } = useGroupScreen();
  return `${tab} ${home}`;
}

/** As on a screen that is not a home one (Payments, Activity). */
const away = (children: ReactNode) =>
  renderToStaticMarkup(
    createElement(
      ScreensContext,
      { value: { tab: "activity", setTab: () => {}, home: false } },
      children,
    ),
  );

describe("GroupScreens", () => {
  it.each([
    [true, "members true"],
    [false, "expenses true"],
  ])("getting started %s: opens %j, with the cards", (gettingStarted, open) => {
    expect(
      renderToStaticMarkup(
        // Typed as required, but given as createElement wants it.
        createElement(
          GroupScreens,
          { gettingStarted } as Parameters<typeof GroupScreens>[0],
          createElement(Open),
        ),
      ),
    ).toBe(open);
  });

  it("shows the cards at every width on a home screen, else only from md", () => {
    expect(renderToStaticMarkup(CARDS)).not.toContain("max-md:hidden");
    expect(away(CARDS)).toMatch(/^<div class="[^"]*max-md:hidden">cards/);
  });

  it("heads a panel on phones only, larger where it is the screen's title", () => {
    const small = renderToStaticMarkup(HEADING);
    expect(small).toMatch(/^<div class="[^"]*md:hidden">/);
    expect(small).toMatch(/<h2 class="text-xl [^"]*">Members<\/h2>/);
    expect(small).toContain("3 people in this group");
    expect(away(HEADING)).toMatch(/<h2 class="text-3xl[^"]*">Members<\/h2>/);
  });

  it("away from home keeps the group's h1 for screen readers and puts the name in the bar", () => {
    const html = away(
      createElement(GroupHeader, {
        groupId: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b",
        name: "Office",
        currency: "MMK",
        summary: "MMK · 1 member · 6,000 spent",
        newestExpense: undefined,
        transfers: [],
        justCreated: false,
      }),
    );
    expect(html).toMatch(/<h1 class="[^"]*max-md:sr-only[^"]*">Office<\/h1>/);
    expect(html).toMatch(/data-bar-title=""[^>]*>Office</);
    expect(html).toMatch(/<p class="[^"]*max-md:hidden[^"]*">MMK · 1 member/);
  });
});
