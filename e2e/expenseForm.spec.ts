import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  dateField,
  openDialog,
  openEditExpense,
  waitForHydration,
  steppedBack,
} from "./helpers";

// Add expense form as in mockup C-Expense: Amount | Date on one row (the
// calendar opens across both), Paid by and Shared by as pills, Split as one
// segmented bar that stays one row on phones, and the amount rule only with
// an Amount error. 320px: the narrowest phone we support.
test.describe.configure({ mode: "parallel" });

const SIZES = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone 390", width: 390, height: 844 },
  { name: "phone 375", width: 375, height: 812 },
  { name: "phone 360", width: 360, height: 740 },
  { name: "phone 320", width: 320, height: 640 },
];

async function openAddExpense(
  page: Page,
  members = ["Aung", "Bo Bo", "Chit"],
): Promise<Locator> {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("Coffee run");
  for (const member of members) {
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

test("phone: a failed Add or Edit expense scrolls to its error", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const add = await openAddExpense(page, ["Aung", "Bo Bo", "Chit", "Mya"]);
  const amount = add.getByLabel(/^Amount/);
  const save = add.getByRole("button", { name: "Add expense" });
  await amount.fill("9000");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();

  // Down: the sum's error is the last line of the form.
  const wrongSum = async (form: Locator) => {
    await form.getByRole("radio", { name: "Exact amounts" }).check();
    await form
      .getByRole("group", { name: "Exact amounts" })
      .getByRole("textbox", { name: "Aung", exact: true })
      .fill("1000");
  };
  await wrongSum(add);
  await save.click();
  await expect(add.getByText(/^Error: The amounts add up/)).toBeInViewport({
    ratio: 1,
  });

  // Up: Amount is the first field, now scrolled away.
  await amount.fill("abc");
  await add.getByRole("textbox", { name: "Mya", exact: true }).focus();
  await expect(amount).not.toBeInViewport();
  await save.click();
  await expect(add.getByText(/^Error: Enter a/)).toBeInViewport({ ratio: 1 });

  await add.getByRole("radio", { name: "Equally" }).check();
  await amount.fill("9000");
  await save.click();
  await expect(add).toBeHidden();

  // The pointer rests where the button was, so on the toast, which then stays
  // and covers the row. A finger does not hover; a fresh page has no toast.
  await steppedBack(page);
  await page.reload();
  const edit = await openEditExpense(
    page,
    page.getByRole("tabpanel", { name: /^Expenses/ }),
    "No description",
  );
  await wrongSum(edit);
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByText(/^Error: The amounts add up/)).toBeInViewport({
    ratio: 1,
  });
});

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
    // And is not cut ("28 May 2026" is the widest month's, whatever today is),
    // also where text is drawn a little wider (Linux CI was): 3px in all.
    const cut = await date.locator("span").evaluate((span) => {
      const shown = span.textContent;
      span.textContent = "28 May 2026";
      span.style.letterSpacing = "0.3px";
      const result = span.scrollWidth > span.clientWidth;
      span.textContent = shown;
      span.style.letterSpacing = "";
      return result;
    });
    expect(cut).toBe(false);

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

    // The calendar spans the Amount | Date row (a phone: a little wider).
    await date.click();
    const calendar = dialog.getByRole("grid");
    await expect(calendar).toBeVisible();
    const panel = calendar.locator("xpath=..");
    const p = await box(panel);
    expect(p.x).toBeLessThanOrEqual(a.x + 1);
    expect(p.x + p.width).toBeGreaterThanOrEqual(d.x + d.width - 1);
    // Each day stays a usable target.
    const day = await box(calendar.getByRole("button").first());
    expect(day.width).toBeGreaterThanOrEqual(size.width < 353 ? 38 : 44);
  });
}

// The name pills look 36px tall; a before: layer stretches each hit area to
// 44px, and rows of pills sit close enough that the areas must not overlap.
test("phone 320: a tap 3px above or below a 36px name pill still picks it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  // Long enough to wrap, so two rows of pills meet.
  const dialog = await openAddExpense(page, [
    "Aung Kyaw Moe",
    "Thandar Hlaing",
    "Chit Su Wai",
  ]);
  const radios = dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio");
  await expect(radios).toHaveCount(3);
  const rows = new Set<number>();
  for (const radio of await radios.all()) {
    const pill = radio.locator("..");
    await pill.scrollIntoViewIfNeeded();
    const b = await box(pill);
    rows.add(await pill.evaluate((el) => (el as HTMLElement).offsetTop));
    expect(Math.round(b.height)).toBe(36);
    expect(b.width).toBeGreaterThanOrEqual(44);
    for (const y of [b.y - 3, b.y + b.height + 3]) {
      const value = await page.evaluate(
        ([x, y]) =>
          document
            .elementFromPoint(x, y)
            ?.closest("label")
            ?.querySelector("input")?.value,
        [b.x + b.width / 2, y],
      );
      expect(value).toBe(await radio.getAttribute("value"));
    }
  }
  expect(rows.size).toBeGreaterThan(1);
});

// Browser-only parts: the ✓ follows :checked (CSS :has()), and the amount
// rule appears after a failed submit. The markup is unit-tested.
test("a pill's ✓ follows its box; the amount rule shows after an error", async ({
  page,
}) => {
  const dialog = await openAddExpense(page);
  await expect(dialog.getByText(/, at most /)).toBeHidden();

  const sharedBy = dialog.getByRole("group", { name: "Shared by" });
  const chit = sharedBy.getByRole("checkbox", { name: "Chit" });
  const chitTick = sharedBy
    .locator("label", { hasText: "Chit" })
    .locator("svg");
  await expect(chitTick).toBeVisible();
  await chit.uncheck();
  await expect(chitTick).toBeHidden();

  // An empty amount: the error and the rule show under Amount.
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog.getByLabel(/^Amount/)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(dialog.getByText(/^Whole numbers only, at most /)).toBeVisible();
});
