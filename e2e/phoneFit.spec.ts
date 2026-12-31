import { expect, test, type Locator, type Page } from "@playwright/test";
import { waitForHydration } from "./helpers";

// Found on the user's iPhone 17 Pro Max, opened from the home screen
// (2026-12-29): the bottom bar's button touched the home line. Chromium has no
// such line, so the room it needs is emulated.
test.describe.configure({ mode: "parallel" });

const PHONE = { width: 440, height: 894 };
const HOME_LINE = 34;

test.use({ viewport: PHONE });

async function setInsets(
  page: Page,
  insets: { top?: number; bottom?: number; left?: number; right?: number },
) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
}

async function createGroup(page: Page) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E phone fit");
  for (const member of ["Aung", "Su"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  // The page's own script then adds it to this browser's list.
  await page.waitForFunction(() =>
    localStorage.getItem("shinn.recentGroups")?.includes("E2E phone fit"),
  );
}

/** From the target's bottom to the screen's. */
async function under(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  return page.viewportSize()!.height - box.y - box.height;
}

const newGroup = (page: Page) =>
  page.getByRole("main").getByRole("link", { name: "New group" });

test("the bottom bar's button stays clear of the home line", async ({
  page,
}) => {
  await createGroup(page);
  await page.goto("/");
  await expect(newGroup(page)).toBeVisible();
  expect(await under(page, newGroup(page))).toBe(16);
  await setInsets(page, { bottom: HOME_LINE });
  // 12px lower was too near the line on the user's iPhone (2026-12-30).
  await expect.poll(() => under(page, newGroup(page))).toBe(HOME_LINE);
});

test("a dialog's corners curve like a card's, only larger", async ({
  page,
}) => {
  await createGroup(page);
  await page.goto("/");
  const corner = (target: Locator) =>
    target.evaluate((el) => {
      const style = getComputedStyle(el);
      return [
        style.borderTopLeftRadius,
        style.getPropertyValue("corner-top-left-shape"),
      ];
    });
  const card = await corner(page.locator("#home-groups-list"));
  await page.locator("#home-groups-list a").click();
  const menu = page.getByRole("button", { name: "Group menu" });
  await waitForHydration(menu);
  await menu.click();
  const sheet = page.locator("dialog[open]");
  await expect(sheet).toBeVisible();
  expect(card).toEqual(["34px", "superellipse(1.6)"]);
  expect(await corner(sheet)).toEqual(["56px", "superellipse(1.6)"]);
});

test("the Menu floats, clear of the home line", async ({ page }) => {
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await waitForHydration(menu);
  await menu.click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  await expect(drawer).toBeVisible();
  const edges = async () => {
    const box = (await drawer.boundingBox())!;
    return [box.x, box.y, box.width, await under(page, drawer)];
  };
  expect(await edges()).toEqual([8, 8, 300, 8]);
  // As a pop-up: 20px over the line (user, 2026-12-31).
  await setInsets(page, { bottom: HOME_LINE });
  await expect.poll(edges).toEqual([8, 8, 300, 20]);
});

test("sideways, the page keeps clear of the notch", async ({ page }) => {
  await page.setViewportSize({ width: 956, height: 440 });
  await createGroup(page);
  await setInsets(page, { left: 62, right: 62, bottom: 21 });
  const sidebar = page.getByRole("complementary");
  await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(62);
  // The toast centres on what is right of the sidebar (240px): 252px and on.
  const toast = page.locator("[data-toast-region]").first();
  expect((await toast.boundingBox())!.x).toBe(62 + 252);
  const main = (await page.getByRole("main").boundingBox())!;
  expect(main.x + main.width).toBe(956 - 62);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("sideways on a small phone, bars, Menu and toast clear a notch on one side", async ({
  page,
}) => {
  await page.setViewportSize({ width: 693, height: 320 });
  await createGroup(page);
  await setInsets(page, { left: 50, bottom: 21 });
  const x = async (target: Locator) => (await target.boundingBox())!.x;
  const groups = page.getByRole("link", { name: "Groups", exact: true });
  await expect.poll(() => x(groups)).toBeGreaterThanOrEqual(50);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await page.goto("/");
  await setInsets(page, { right: 50, bottom: 21 });
  await expect
    .poll(async () => {
      const box = (await newGroup(page).boundingBox())!;
      return Math.round(693 - box.x - box.width);
    })
    .toBe(50);
  await setInsets(page, { left: 50, bottom: 21 });
  await expect
    .poll(() => x(page.locator("[data-toast-region]").first()))
    .toBe(50);
  await page.getByRole("button", { name: "Menu" }).click();
  const logo = page.getByRole("dialog").getByRole("link", { name: /home/ });
  await expect.poll(() => x(logo)).toBeGreaterThanOrEqual(50);
});

test("under a status bar, a full dialog and the sidebar stay on the screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 440, height: 500 });
  await createGroup(page);
  await setInsets(page, { top: 62, bottom: HOME_LINE });
  await page.getByRole("button", { name: "Add expense" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add expense" });
  await expect(dialog).toBeVisible();
  const top = async () => (await dialog.boundingBox())!.y;
  await expect.poll(top).toBeGreaterThanOrEqual(62);
  // The sheet ends above the home line's own 13px: at 8px it lay over it
  // (user's iPhone, 2026-12-31).
  const save = dialog.getByRole("button", { name: "Add expense" });
  await expect.poll(() => under(page, dialog)).toBe(20);
  expect(await under(page, save)).toBeGreaterThanOrEqual(HOME_LINE);
  // As useKeyboardRoom sets them while the keyboard is up: all but the gaps.
  await dialog.evaluate((el) => {
    el.style.setProperty("--sheet-bottom", "8px");
    el.style.setProperty("--sheet-room", `${window.innerHeight - 16}px`);
  });
  expect(await top()).toBeGreaterThanOrEqual(62);

  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto("/about");
  await expect(page.getByRole("complementary")).toBeVisible();
  const side = (await page.getByRole("complementary").boundingBox())!;
  expect(side.y).toBe(62);
  expect(side.y + side.height).toBe(700 - HOME_LINE);
});
