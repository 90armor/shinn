import { expect, test, type Page } from "@playwright/test";
import { addExpenseOpener, openDialog, waitForHydration } from "./helpers";

// UI review 2026-12-21, items 6, 12 and 13 (mockup "Dialogs (phone sheets)"):
// what only a browser can show (computed styles). The markup, and item 6
// (Edit group's read-only currency), are in the unit tests.
test.describe.configure({ mode: "parallel" });

async function createGroup(page: Page) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("Form polish");
  for (const member of ["Aung", "Bo Bo"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
}

// Item 12: an empty Amount reads "0" in normal weight, so it never looks
// typed in; a typed amount stays big and semibold.
test("Amount placeholder is normal weight, the typed amount semibold", async ({
  page,
}) => {
  await createGroup(page);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  const amount = dialog.getByLabel("Amount (MMK)");
  await expect(amount).toHaveAttribute("placeholder", "0");
  const weights = await amount.evaluate((el) => ({
    placeholder: getComputedStyle(el, "::placeholder").fontWeight,
    value: getComputedStyle(el).fontWeight,
  }));
  expect(weights).toEqual({ placeholder: "400", value: "600" });
});

// Item 13: a Paid by error turns the legend red over one message; the pills
// keep their normal thin grey edge (no red ring on each).
test("Paid by error: red legend and message, pills keep their grey edge", async ({
  page,
}) => {
  await createGroup(page);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  const paidBy = dialog.getByRole("radiogroup", { name: "Paid by" });
  const pills = paidBy.locator("label");
  await expect(pills).toHaveCount(2);
  const edge = await pills
    .first()
    .evaluate((el) => getComputedStyle(el).boxShadow);
  expect(edge).toContain("1px inset");
  await dialog.getByLabel("Amount (MMK)").fill("5000");
  await dialog.getByRole("button", { name: "Add expense" }).click();

  const message = paidBy.getByText("Error: Choose who paid");
  await expect(message).toBeVisible();
  const danger = await message.evaluate((el) => getComputedStyle(el).color);
  const legend = paidBy.locator("legend");
  expect(await legend.evaluate((el) => getComputedStyle(el).color)).toBe(
    danger,
  );
  for (const pill of await pills.all()) {
    const shadow = await pill.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(shadow).toBe(edge);
    expect(shadow).not.toContain(danger);
  }

  // Corrected: the error goes at once.
  await pills.first().click();
  await expect(message).toHaveCount(0);
});
