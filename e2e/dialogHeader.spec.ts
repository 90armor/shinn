import { expect, test, type Locator, type Page } from "@playwright/test";
import { addExpenseOpener, openDialog, waitForHydration } from "./helpers";

// What closes a dialog stays in view while its content scrolls: on a phone
// from the start, on the web too since 2027-01-02 (user), and in the Menu.
test.describe.configure({ mode: "parallel" });

async function createGroup(page: Page) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E dialog header");
  for (const name of ["Aung", "Bo"]) {
    await box.fill(name);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
}

/** Turns the wheel over `dialog` until `last` shows, then checks `fixed`. */
async function expectFixedWhileScrolling(
  page: Page,
  dialog: Locator,
  last: Locator,
  fixed: Locator[],
) {
  await expect(last).not.toBeInViewport({ ratio: 1 });
  const before = await Promise.all(fixed.map((part) => part.boundingBox()));
  const box = (await dialog.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 2_000);
  await expect(last).toBeInViewport({ ratio: 1 });
  const after = await Promise.all(fixed.map((part) => part.boundingBox()));
  expect(after).toEqual(before);
  for (const part of fixed) await expect(part).toBeInViewport({ ratio: 1 });
}

test("on the web a long dialog scrolls under its title, ✕ and buttons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await createGroup(page);
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await expectFixedWhileScrolling(
    page,
    add,
    add.getByText("Split equally between everyone checked."),
    [
      add.getByRole("heading", { name: "Add expense" }),
      add.getByRole("button", { name: "Close", exact: true }),
      add.getByRole("button", { name: "Add expense" }),
    ],
  );
});

test("on the web the scroll keys move a dialog that just opened, not the page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await createGroup(page);
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(add.getByRole("heading", { name: "Add expense" })).toBeFocused();
  const pageY = await page.evaluate(() => window.scrollY);
  const last = add.getByText("Split equally between everyone checked.");
  await page.keyboard.press("End");
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("PageUp");
  await expect(last).not.toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(pageY);
});

test("the phone Menu's ✕ stays while the Menu scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 300 });
  // With a group to list (Home lists them itself), it is longer than the window.
  await createGroup(page);
  // The group page remembers it once hydrated.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("shinn.recentGroups")))
    .toContain("E2E dialog header");
  await page.goto("/about");
  const menu = await openDialog(
    page,
    page.getByRole("button", { name: "Menu", exact: true }),
    "Menu",
  );
  await expectFixedWhileScrolling(
    page,
    menu,
    menu.getByRole("link", { name: "About and privacy" }),
    [menu.getByRole("button", { name: "Close menu" })],
  );
});
