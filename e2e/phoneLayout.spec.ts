import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  expenseRowButton,
  openDialog,
  openTab,
  toast,
  waitForHydration,
  steppedBack,
} from "./helpers";

// Phone layout (mockup row D): below `md` Repeat… and Add expense are a bar at
// the bottom of the screen; below `sm` the underline tab row spreads
// across the width (sliding sideways under 360px), a Modal is a bottom sheet that a downward swipe on its handle or
// title closes. 375px: a common
// iPhone width; 320px: the narrowest phone we support.
test.describe.configure({ mode: "parallel" });

const PHONE = { width: 375, height: 812 };

// The page shows on every side of a sheet (user, 2026-12-22).
const SHEET_GAP = 8;

// 12 members, so the Members tab shows a two-digit count ("Members 12").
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

/** The bar's box. Found by its attribute: it has no role or name of its own. */
async function barBox(page: Page) {
  return (await page.locator("[data-bottom-bar]:visible").boundingBox())!;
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

/**
 * The tab row (underline tabs): one row, no text spilling, no page scroll.
 * From 360px every tab fits; narrower, the row slides sideways inside its
 * own scroller, never the page.
 */
async function expectTabsFit(page: Page) {
  const viewport = page.viewportSize()!;
  const list = page.getByRole("tablist", { name: "Group details" });
  const tabs = await list.getByRole("tab").all();
  expect(tabs).toHaveLength(4);
  const boxes = [];
  for (const tab of tabs) {
    const name = (await tab.textContent()) ?? "";
    const box = await tab.boundingBox();
    expect(box, name).not.toBeNull();
    boxes.push(box!);
    // Text wider than its tab would spill over the next one.
    expect(
      await tab.evaluate((t) => t.scrollWidth <= t.clientWidth),
      name,
    ).toBe(true);
  }
  for (const box of boxes) expect(box.y).toBeCloseTo(boxes[0].y, 0);
  const scroller = await list.evaluate((l) => ({
    scroll: l.parentElement!.scrollWidth,
    client: l.parentElement!.clientWidth,
  }));
  // From 360px every tab fits; narrower, the row may slide sideways inside
  // its own scroller (checked below: never the page).
  if (viewport.width >= 360) {
    expect(scroller.scroll).toBeLessThanOrEqual(scroller.client);
    const last = boxes[boxes.length - 1];
    expect(last.x + last.width).toBeLessThanOrEqual(viewport.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    viewport.width,
  );
}

test.describe("phone layout", () => {
  test.use({ viewport: PHONE });

  test("Repeat… and Add expense stay in a bar at the bottom, clear of what is above", async ({
    page,
  }) => {
    await createGroupWithMembers(page, "E2E bottom bar");
    await expect(page.locator("[data-bottom-bar]:visible")).toHaveCount(0);
    // Short, so the page scrolls and lines sit behind the bar.
    await page.setViewportSize({ width: 375, height: 500 });
    await addCoffee(page);

    // A toast sits above the bar.
    const added = toast(page).getByText("Expense added");
    await expect(added).toBeVisible();
    const toastBox = (await toast(page).boundingBox())!;
    expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(
      (await barBox(page)).y,
    );

    // On the bottom edge, also after scrolling to the end, where the last
    // Expenses row is clear of it.
    const atBottomEdge = async () => {
      const box = await barBox(page);
      expect([box.x, box.y + box.height, box.width]).toEqual([0, 500, 375]);
    };
    await atBottomEdge();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await atBottomEdge();
    const row = expenseRowButton(
      page.getByRole("tabpanel", { name: "Expenses" }),
      "Coffee",
    );
    const rowBox = (await row.boundingBox())!;
    expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(
      (await barBox(page)).y,
    );

    // Tab from the bar: no line gets the focus behind it (WCAG 2.4.11).
    await page.evaluate(() => window.scrollTo(0, 0));
    await addExpenseOpener(page).focus();
    for (const name of [
      /^Mark paid/,
      /^Mark paid/,
      /^Mark paid/,
      /^Show all/,
    ]) {
      await page.keyboard.press("Tab");
      const focused = page.locator(":focus");
      await expect(focused).toHaveText(name);
      const box = (await focused.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual((await barBox(page)).y);
    }

    // One row at every phone width: Repeat… as wide as its words, Add expense
    // the rest.
    for (const width of [320, 375, 700]) {
      await page.setViewportSize({ width, height: 500 });
      const repeat = (await page
        .getByRole("button", { name: "Repeat…" })
        .boundingBox())!;
      const add = (await addExpenseOpener(page).boundingBox())!;
      expect(repeat.x, `${width}`).toBe(16);
      expect(repeat.width, `${width}`).toBeLessThan(130);
      expect(add.y, `${width}`).toBe(repeat.y);
      expect(add.x, `${width}`).toBeCloseTo(repeat.x + repeat.width + 8, 0);
      expect(add.x + add.width, `${width}`).toBeCloseTo(width - 16, 0);
      expect([repeat.height, add.height], `${width}`).toEqual([48, 48]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }

    // From md the buttons are in the card, between its heading and the lines.
    // Beside the heading or wrapped under it: that depends on the font's
    // width, and there are only a few pixels to spare.
    await page.setViewportSize({ width: 1280, height: 800 });
    const card = page.getByRole("region", { name: "Who pays whom" });
    const cardBox = (await card.boundingBox())!;
    const list = (await card
      .getByRole("list", { name: "Who pays whom" })
      .boundingBox())!;
    const add = (await addExpenseOpener(page).boundingBox())!;
    expect(add.y).toBeGreaterThan(cardBox.y);
    expect(add.y + add.height).toBeLessThanOrEqual(list.y);
    expect(add.x).toBeGreaterThan(cardBox.x);
    expect(add.x + add.width).toBeLessThan(cardBox.x + cardBox.width);
  });

  test("a long payment list shows 3 lines; Show all opens it, Show fewer folds it and stays in view", async ({
    page,
  }) => {
    await createGroupWithMembers(page, "E2E long list");
    await page.setViewportSize({ width: 375, height: 500 });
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
    // A long tab under the list, so the page stays longer than the screen.
    await openTab(page, "Members");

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

  test("tabs fit one row, Add expense is a floating bottom sheet", async ({
    page,
  }) => {
    await createGroupWithMembers(page, "E2E phone layout");

    // First expense through the sheet (Get started card's Add expense).
    const dialog = await openAddExpense(page);
    await expectSheet(page, dialog);
    // Every corner round, an edge on every side.
    const edges = await dialog.evaluate((d) => {
      const s = getComputedStyle(d);
      return {
        radius: s.borderRadius,
        border: s.borderWidth,
        fitsAbove: d.getBoundingClientRect().top >= 48,
      };
    });
    expect(edges).toEqual({ radius: "56px", border: "1px", fitsAbove: true });
    await dialog.getByLabel("Amount (USD)").fill("24.00");
    await dialog.getByLabel("Description (optional)").fill("Coffee");
    await dialog
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Aung" })
      .check();
    await dialog.getByRole("button", { name: "Add expense" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByRole("tab", { name: "Members 12" })).toBeVisible();
    await expectTabsFit(page);
    await openTab(page, "Activity");
    await expectTabsFit(page);

    await page.setViewportSize({ width: 360, height: 700 });
    await expectTabsFit(page);

    await page.setViewportSize({ width: 320, height: 700 });
    await expectTabsFit(page);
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
