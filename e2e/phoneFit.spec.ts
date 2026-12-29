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
  await expect.poll(() => under(page, newGroup(page))).toBe(HOME_LINE);
});

test("a dialog's corners match a card's", async ({ page }) => {
  await createGroup(page);
  await page.goto("/");
  const corner = (target: Locator) =>
    target.evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  const card = await corner(page.locator("#home-groups-list"));
  await page.locator("#home-groups-list a").click();
  const menu = page.getByRole("button", { name: "Group menu" });
  await waitForHydration(menu);
  await menu.click();
  const sheet = page.locator("dialog[open]");
  await expect(sheet).toBeVisible();
  expect(await corner(sheet)).toBe(card);
  expect(card).toBe("28px");
});

test("sideways, the page keeps clear of the notch", async ({ page }) => {
  await page.setViewportSize({ width: 956, height: 440 });
  await createGroup(page);
  await setInsets(page, { left: 62, right: 62, bottom: 21 });
  const sidebar = page.getByRole("complementary");
  await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(62);
  const main = (await page.getByRole("main").boundingBox())!;
  expect(main.x + main.width).toBe(956 - 62);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});
