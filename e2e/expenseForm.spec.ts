import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  dateField,
  openDialog,
  waitForHydration,
} from "./helpers";

// Add expense form as in mockup C-Expense: Amount | Date on one row (the
// calendar opens across both), Paid by and Shared by as pills, Split as one
// segmented bar that stays one row on phones, and the amount rule only with
// an Amount error. 320px: the narrowest phone we support.
test.describe.configure({ mode: "parallel" });

const SIZES = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone 375", width: 375, height: 812 },
  { name: "phone 320", width: 320, height: 640 },
];

async function openAddExpense(page: Page): Promise<Locator> {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("Coffee run");
  for (const member of ["Aung", "Bo Bo", "Chit"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  return openDialog(page, addExpenseOpener(page), "Add expense");
}

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error("not visible");
  return b;
}

for (const size of SIZES) {
  test(`${size.name}: Amount beside Date, Split in one row, calendar across both`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const dialog = await openAddExpense(page);

    const amount = dialog.getByLabel(/^Amount/);
    const date = dateField(dialog);
    const a = await box(amount);
    const d = await box(date);
    expect(Math.round(a.y)).toBe(Math.round(d.y));
    expect(a.x + a.width).toBeLessThan(d.x);
    // The date ("17 Dec 2026") stays on one line, at 320px too.
    expect(Math.round(d.height)).toBe(44);

    // Split: three segments side by side, each one 44px line, none clipped.
    const split = dialog.getByRole("radiogroup", { name: "Split" });
    const segments = split.locator("label");
    await expect(segments).toHaveCount(3);
    const tops = new Set<number>();
    for (const segment of await segments.all()) {
      const s = await box(segment);
      tops.add(Math.round(s.y));
      expect(Math.round(s.height)).toBe(44);
      const fits = await segment.evaluate(
        (el) => el.scrollWidth <= el.clientWidth,
      );
      expect(fits).toBe(true);
    }
    expect(tops.size).toBe(1);

    // The calendar spans the Amount | Date row (a phone: the sheet's width).
    await date.click();
    const calendar = dialog.getByRole("grid");
    await expect(calendar).toBeVisible();
    const panel = calendar.locator("xpath=..");
    const p = await box(panel);
    expect(p.x).toBeLessThanOrEqual(a.x + 1);
    expect(p.x + p.width).toBeGreaterThanOrEqual(d.x + d.width - 1);
    // Each day stays a usable target.
    const day = await box(calendar.getByRole("button").first());
    expect(day.width).toBeGreaterThanOrEqual(size.width < 350 ? 38 : 44);
  });
}

test("Paid by and Shared by are pills; the amount rule shows only with an error", async ({
  page,
}) => {
  const dialog = await openAddExpense(page);
  await expect(dialog.getByText(/at most 9,999,999,999/)).toBeHidden();

  const paidBy = dialog.getByRole("radiogroup", { name: "Paid by" });
  const boBo = paidBy.getByRole("radio", { name: "Bo Bo" });
  await boBo.check();
  await expect(boBo).toBeChecked();
  const fill = (name: string) =>
    paidBy
      .locator("label", { hasText: name })
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await fill("Bo Bo")).not.toBe(await fill("Aung"));

  // Shared by: everyone checked by default; unchecking hides the ✓.
  const sharedBy = dialog.getByRole("group", { name: "Shared by" });
  const chit = sharedBy.getByRole("checkbox", { name: "Chit" });
  await expect(chit).toBeChecked();
  const chitTick = sharedBy
    .locator("label", { hasText: "Chit" })
    .locator("svg");
  await expect(chitTick).toBeVisible();
  await chit.uncheck();
  await expect(chitTick).toBeHidden();

  // Split segments still show and hide their sections.
  await dialog.getByRole("radio", { name: "Shares" }).check();
  await expect(dialog.getByRole("group", { name: "Shares" })).toBeVisible();
  await expect(sharedBy).toBeHidden();
  await dialog.getByRole("radio", { name: "Equally" }).check();

  // An empty amount: the error and the rule show under Amount.
  await dialog.getByRole("button", { name: "Add expense" }).click();
  const amount = dialog.getByLabel(/^Amount/);
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(
    dialog.getByText("Whole numbers only, at most 9,999,999,999"),
  ).toBeVisible();
});
