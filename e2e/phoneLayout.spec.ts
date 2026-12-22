import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  openTab,
  waitForHydration,
} from "./helpers";

// Phone layout (mockup row D): below `sm` the underline tab row spreads
// across the width (sliding sideways under 360px), a Modal is a bottom sheet that a downward swipe on its handle or
// title closes, and the page's main action is full width. 375px: a common
// iPhone width; 320px: the narrowest phone we support.
test.describe.configure({ mode: "parallel" });

const PHONE = { width: 375, height: 812 };

// The page shows on every side of a sheet (user, 2026-12-22).
const SHEET_GAP = 12;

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

/** The dialog's box: a sheet floats 12px from the viewport's sides and bottom. */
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
    expect(edges).toEqual({ radius: "12px", border: "1px", fitsAbove: true });
    await dialog.getByLabel("Amount (USD)").fill("24.00");
    await dialog.getByLabel("Description (optional)").fill("Coffee");
    await dialog
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Aung" })
      .check();
    await dialog.getByRole("button", { name: "Add expense" }).click();
    await expect(dialog).toBeHidden();

    // Who-pays-whom card now: Repeat… and Add expense share one row in equal
    // halves (mockup D-Group), and the row fills the card's content width.
    const opener = addExpenseOpener(page);
    await expect(opener).toBeVisible();
    const widths = await opener.evaluate((button) => {
      const row = button.parentElement!;
      return {
        button: button.getBoundingClientRect().width,
        repeat: row.firstElementChild!.getBoundingClientRect().width,
        row: row.getBoundingClientRect().width,
        card: row.parentElement!.clientWidth,
      };
    });
    await expect(page.getByRole("button", { name: "Repeat…" })).toBeVisible();
    expect(widths.row).toBeCloseTo(widths.card, 0);
    expect(widths.button).toBeCloseTo(widths.repeat, 0);

    await expect(page.getByRole("tab", { name: "Members 12" })).toBeVisible();
    await expectTabsFit(page);
    await openTab(page, "Activity");
    await expectTabsFit(page);

    await page.setViewportSize({ width: 360, height: 700 });
    await expectTabsFit(page);

    await page.setViewportSize({ width: 320, height: 700 });
    await expectTabsFit(page);
    // Under 360px the two stack: Add expense full width on top, Repeat…
    // under it, each on one line (audit item 2).
    const repeat = page.getByRole("button", { name: "Repeat…" });
    const addBox = (await opener.boundingBox())!;
    const repeatBox = (await repeat.boundingBox())!;
    expect(repeatBox.y).toBeGreaterThan(addBox.y + addBox.height - 1);
    expect(addBox.width).toBeCloseTo(repeatBox.width, 0);
    for (const button of [opener, repeat]) {
      expect(
        await button.evaluate((b) => b.getBoundingClientRect().height),
      ).toBeLessThanOrEqual(44);
    }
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
