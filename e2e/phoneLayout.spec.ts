import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  openTab,
  waitForHydration,
} from "./helpers";

// Phone layout (mockup row D): below `sm` the tab row is one row of equal
// tabs, a Modal is a bottom sheet that a downward swipe on its handle or
// title closes, and the page's main action is full width. 375px: a common
// iPhone width; 320px: the narrowest phone we support.
test.describe.configure({ mode: "parallel" });

const PHONE = { width: 375, height: 812 };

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

async function openAddExpense(page: Page): Promise<Locator> {
  return openDialog(page, addExpenseOpener(page), "Add expense");
}

/** The dialog's box: a sheet sits on the viewport's bottom edge, full width. */
async function expectSheet(page: Page, dialog: Locator) {
  const viewport = page.viewportSize()!;
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      return box && [box.x, Math.round(box.y + box.height), box.width];
    })
    .toEqual([0, viewport.height, viewport.width]);
}

/** The tab row: one row, equal widths, no text spilling, no page scroll. */
async function expectTabsFit(page: Page) {
  const viewport = page.viewportSize()!;
  const tabs = await page
    .getByRole("tablist", { name: "Group details" })
    .getByRole("tab")
    .all();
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
    expect(box!.x + box!.width, name).toBeLessThanOrEqual(viewport.width);
  }
  for (const box of boxes) {
    expect(box.y).toBeCloseTo(boxes[0].y, 0);
    expect(box.width).toBeCloseTo(boxes[0].width, 0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    viewport.width,
  );
}

test.describe("phone layout", () => {
  test.use({ viewport: PHONE });

  test("tabs fit one row, Add expense is a full-width bottom sheet", async ({
    page,
  }) => {
    await createGroupWithMembers(page, "E2E phone layout");

    // First expense through the sheet (Get started card's Add expense).
    const dialog = await openAddExpense(page);
    await expectSheet(page, dialog);
    await dialog.getByLabel("Amount (USD)").fill("24.00");
    await dialog.getByLabel("Description (optional)").fill("Coffee");
    await dialog
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Aung" })
      .check();
    await dialog.getByRole("button", { name: "Add expense" }).click();
    await expect(dialog).toBeHidden();

    // Who-pays-whom card now: its Add expense fills the card's content width.
    const opener = addExpenseOpener(page);
    await expect(opener).toBeVisible();
    const widths = await opener.evaluate((button) => ({
      button: button.getBoundingClientRect().width,
      parent: button.parentElement!.clientWidth,
    }));
    expect(widths.button).toBeCloseTo(widths.parent, 0);

    await expect(page.getByRole("tab", { name: "Members 12" })).toBeVisible();
    await expectTabsFit(page);
    await openTab(page, "Activity");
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

test("from sm up the Modal is still a centred dialog", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createGroupWithMembers(page, "E2E desktop dialog");
  const dialog = await openAddExpense(page);
  const box = (await dialog.boundingBox())!;
  expect(box.width).toBeLessThan(1280);
  expect(box.y + box.height).toBeLessThan(800);
});
