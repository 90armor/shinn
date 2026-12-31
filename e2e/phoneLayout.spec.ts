import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  waitForHydration,
  steppedBack,
} from "./helpers";

// Phone layout (mockup row D): below `sm` a Modal is a bottom sheet that a
// downward swipe on its handle or title closes, and a long payment list folds.
// The tabs' bar: bottomNav.spec.ts. 375px: a common iPhone width.
test.describe.configure({ mode: "parallel" });

const PHONE = { width: 375, height: 812 };

// The page shows on every side of a sheet (user, 2026-12-22).
const SHEET_GAP = 8;

// 12 members, so 11 payments.
const NAMES = [
  "Aung",
  "Bo Bo",
  "Chit",
  "Daw Mya",
  "Ei Ei",
  "Hla",
  "Khin",
  "Kyaw",
  "Min Min",
  "Nilar",
  "Su",
  "Thida",
];

async function createGroupWithMembers(page: Page, name: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  // Enter before hydration would send the form instead of adding a chip.
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: "USD" }).check();
  for (const member of NAMES) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
}

/** Coffee, 24.00 USD paid by Aung for all 12: 11 payments of 2.00 to Aung. */
async function addCoffee(page: Page) {
  const dialog = await openAddExpense(page);
  await dialog.getByLabel("Amount (USD)").fill("24.00");
  await dialog.getByLabel("Description (optional)").fill("Coffee");
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
}

async function openAddExpense(page: Page): Promise<Locator> {
  return openDialog(page, addExpenseOpener(page), "Add expense");
}

/** The dialog's box: a sheet floats 8px from the viewport's sides and bottom. */
async function expectSheet(page: Page, dialog: Locator) {
  const viewport = page.viewportSize()!;
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      return box && [box.x, Math.round(box.y + box.height), box.width];
    })
    .toEqual([
      SHEET_GAP,
      viewport.height - SHEET_GAP,
      viewport.width - 2 * SHEET_GAP,
    ]);
}

test.describe("phone layout", () => {
  test.use({ viewport: PHONE });

  test("a long payment list shows 3 lines; Show all opens it, Show fewer folds it and stays in view", async ({
    page,
  }) => {
    await createGroupWithMembers(page, "E2E long list");
    await page.setViewportSize({ width: 375, height: 420 });
    await addCoffee(page);
    // Chromium's scroll anchoring would hide a button left off the screen;
    // not every browser has it.
    await page.addStyleTag({ content: ":root { overflow-anchor: none }" });
    // Hidden lines have no role, so these are the ones on the page.
    const lines = page
      .getByRole("region", { name: "Who pays whom" })
      .getByRole("list", { name: "Who pays whom" })
      .getByRole("listitem");
    await expect(lines).toHaveCount(3);
    await page.getByRole("button", { name: "Show all 11" }).click();
    await expect(lines).toHaveCount(11);
    const fewer = page.getByRole("button", { name: "Show fewer" });
    await fewer.evaluate((button) => button.scrollIntoView({ block: "start" }));
    // Scrolled far down, with the button right under the floating top bar.
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    expect((await fewer.boundingBox())!.y).toBeLessThan(70);
    await fewer.click();
    await expect(lines).toHaveCount(3);
    await expect(
      page.getByRole("button", { name: "Show all 11" }),
    ).toBeInViewport({ ratio: 1 });
  });

  test("Add expense is a floating bottom sheet", async ({ page }) => {
    await createGroupWithMembers(page, "E2E phone layout");

    // First expense through the sheet (Get started card's Add expense).
    const dialog = await openAddExpense(page);
    await expectSheet(page, dialog);
    // Every corner round; its edge is a hairline shadow round every side.
    const edges = await dialog.evaluate((d) => {
      const s = getComputedStyle(d);
      return {
        radius: s.borderRadius,
        hairline: s.boxShadow.includes(" 0px 0px 0px 0.5px"),
        fitsAbove: d.getBoundingClientRect().top >= 48,
      };
    });
    expect(edges).toEqual({ radius: "56px", hairline: true, fitsAbove: true });
  });

  test("a swipe down on the sheet's title closes it; a short one springs back", async ({
    page,
  }) => {
    await createGroupWithMembers(page, "E2E phone swipe");
    const dialog = await openAddExpense(page);
    await dialog.getByLabel("Description (optional)").fill("Kept draft");
    const title = dialog.getByRole("heading", { name: "Add expense" });
    const start = (await title.boundingBox())!;
    const x = start.x + start.width / 2;
    const y = start.y + start.height / 2;

    // Short drag: below the flick minimum, so it springs back.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 30, { steps: 5 });
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    await expectSheet(page, dialog);

    // A long drag with another mouse button does nothing.
    await page.mouse.move(x, y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(x, y + 400, { steps: 10 });
    await page.mouse.up({ button: "middle" });
    await expect(dialog).toBeVisible();
    await expectSheet(page, dialog);

    // Long drag: past a quarter of the sheet's height, so it closes.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 400, { steps: 10 });
    await page.mouse.up();
    await expect(dialog).toBeHidden();

    // Same as Close: the draft is kept.
    const again = await openAddExpense(page);
    await expect(again.getByLabel("Description (optional)")).toHaveValue(
      "Kept draft",
    );
  });
});

// From sm up: a centred dialog, and dragging its title does nothing (the
// swipe is phone-only, where the dialog is a sheet).
test("from sm up the Modal is a centred dialog that a drag doesn't close", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createGroupWithMembers(page, "E2E desktop dialog");
  const dialog = await openAddExpense(page);
  const before = (await dialog.boundingBox())!;
  // Centred: equal space on each side and above and below.
  expect(before.x).toBeCloseTo(1280 - before.x - before.width, 0);
  expect(before.y).toBeCloseTo(800 - before.y - before.height, 0);

  // The dialog can be taller than the window: bring the title into view first.
  const heading = dialog.getByRole("heading", { name: "Add expense" });
  await heading.scrollIntoViewIfNeeded();
  const title = (await heading.boundingBox())!;
  await page.mouse.move(title.x + 10, title.y + 5);
  await page.mouse.down();
  await page.mouse.move(title.x + 10, title.y + 400, { steps: 10 });
  // Mid-drag the dialog has not moved.
  expect(await dialog.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  expect(await dialog.boundingBox()).toEqual(before);
});

test("the ✕ is as far from the top as from the side, so it follows the round corner; the title does not move for it", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await createGroupWithMembers(page, "E2E corner");
  const dialog = await openAddExpense(page);
  const gaps = async () => {
    const sheet = (await dialog.boundingBox())!;
    const close = (await dialog
      .getByRole("button", { name: "Close" })
      .boundingBox())!;
    const title = (await dialog.getByRole("heading").boundingBox())!;
    return {
      top: Math.round(close.y - sheet.y),
      right: Math.round(sheet.x + sheet.width - close.x - close.width),
      title: Math.round(title.y - sheet.y),
    };
  };
  expect(await gaps()).toEqual({ top: 14, right: 14, title: 14 });
  await page.setViewportSize({ width: 1024, height: 800 });
  expect(await gaps()).toEqual({ top: 14, right: 14, title: 14 });
});
