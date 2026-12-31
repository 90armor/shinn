import { expect, test, type Page } from "@playwright/test";
import { openDialog, steppedBack, waitForHydration } from "./helpers";

// Below md the bars' buttons float over the page as glass, as in the Claude
// app (user, 2026-12-30): they stay while the page scrolls, and a group's name
// joins them once its heading is gone.
test.describe.configure({ mode: "parallel" });

test.use({ viewport: { width: 440, height: 600 } });

async function createGroup(page: Page, name: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  for (const member of ["Aung", "Bo", "Chit", "Ei", "Hla", "Khin", "Su"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  await waitForHydration(page.getByRole("button", { name: "Group menu" }));
}

const scrollTo = (page: Page, y: number) =>
  page.evaluate((top) => window.scrollTo(0, top), y);

// In main: from md the sidebar has a Groups link too.
const back = (page: Page) =>
  page.getByRole("main").getByRole("link", { name: "Groups", exact: true });
const more = (page: Page) => page.getByRole("button", { name: "Group menu" });
const topFade = (page: Page) =>
  page.locator('.edge-fade:not([data-edge="bottom"]):visible');
/** It is drawn by its ::before and ::after, which fade together. */
const fadeOpacity = (page: Page) =>
  topFade(page).evaluate((el) => getComputedStyle(el, "::before").opacity);
const barTitle = (page: Page) => page.locator("[data-bar-title]:visible");

test("Back and ⋯ stay while the group scrolls; its name joins them and leaves again", async ({
  page,
}) => {
  await createGroup(page, "E2E top bar");
  const before = [
    await back(page).boundingBox(),
    await more(page).boundingBox(),
  ];
  expect(before).toEqual([
    { x: 16, y: 4, width: 48, height: 48 },
    // In one pill with the share icon.
    { x: 378, y: 6, width: 44, height: 44 },
  ]);
  await expect(barTitle(page)).toHaveCount(0);

  // The heading ends under the bar only after about 60px.
  await scrollTo(page, 20);
  await expect.poll(() => fadeOpacity(page)).toBe("1");
  await expect(barTitle(page)).toHaveCount(0);

  await scrollTo(page, 200);
  await expect(barTitle(page)).toHaveText("E2E top bar");
  expect([
    await back(page).boundingBox(),
    await more(page).boundingBox(),
  ]).toEqual(before);
  const title = (await barTitle(page).boundingBox())!;
  // A tap on it does not reach what it covers.
  expect(
    await page.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x, y)?.hasAttribute("data-bar-title"),
      [title.x + title.width / 2, title.y + title.height / 2],
    ),
  ).toBe(true);
  // In the middle of what the buttons leave: 48px at the left, 92 at the right.
  expect(title.x + title.width / 2).toBeCloseTo(198, 0);
  await openDialog(page, more(page), "E2E top bar");
  await page.keyboard.press("Escape");
  // Closing steps back, and the browser then restores the scroll.
  await steppedBack(page);

  // Again if that restore comes after it.
  await expect(async () => {
    await scrollTo(page, 0);
    await expect(barTitle(page)).toHaveCount(0, { timeout: 500 });
    await expect.poll(() => fadeOpacity(page), { timeout: 500 }).toBe("0");
  }).toPass();
});

test("a long name is cut between the buttons at 320px", async ({ page }) => {
  await createGroup(page, "E2E a very long group name that cannot fit there");
  await page.setViewportSize({ width: 320, height: 600 });
  await scrollTo(page, 400);
  await expect(barTitle(page)).toBeVisible();
  const title = (await barTitle(page).boundingBox())!;
  const left = (await back(page).boundingBox())!;
  const right = (await page
    .getByRole("button", { name: "Share this link" })
    .boundingBox())!;
  expect(title.x).toBeGreaterThanOrEqual(left.x + left.width + 8);
  expect(title.x + title.width).toBeLessThanOrEqual(right.x - 8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("what gets the focus under the bar is scrolled clear of it", async ({
  page,
}) => {
  await createGroup(page, "E2E top focus");
  const add = page.getByRole("button", { name: "Add expense" }).first();
  // On the screen, but under the bar.
  await add.evaluate((el) =>
    window.scrollBy(0, el.getBoundingClientRect().top - 6),
  );
  expect((await add.boundingBox())!.y).toBeCloseTo(6, 0);
  await add.focus();
  await expect
    .poll(async () => (await add.boundingBox())!.y)
    .toBeGreaterThanOrEqual(56);
});

test("Home: the logo scrolls away, Menu stays and opens", async ({ page }) => {
  await createGroup(page, "E2E home bar");
  await page.setViewportSize({ width: 440, height: 320 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await waitForHydration(menu);
  const logo = page.getByRole("link", { name: "Shinn home" });
  // Nothing lies over the logo at rest.
  await expect.poll(() => fadeOpacity(page)).toBe("0");
  await logo.click({ trial: true });
  await expect(page.locator("#home-groups-list")).toBeVisible();
  await scrollTo(page, 100);
  await expect(logo).not.toBeInViewport();
  expect((await menu.boundingBox())!.y).toBe(4);
  const drawer = await openDialog(page, menu, "Menu");
  await expect(
    drawer.getByRole("link", { name: "E2E home bar" }),
  ).toBeVisible();
});

test("the glass is solid where the browser asks for less transparency", async ({
  page,
}) => {
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  const style = () =>
    menu.evaluate((el) => {
      const { backgroundColor, backdropFilter } = getComputedStyle(el);
      return [backgroundColor, backdropFilter];
    });
  expect((await style())[1]).toContain("blur(10px)");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await expect.poll(style).toEqual(["rgb(255, 255, 255)", "none"]);
});

test("from md up nothing floats", async ({ page }) => {
  await createGroup(page, "E2E wide");
  await page.setViewportSize({ width: 768, height: 600 });
  await scrollTo(page, 200);
  await expect(back(page)).toBeHidden();
  await expect(more(page)).toBeHidden();
  await expect(barTitle(page)).toHaveCount(0);
});
