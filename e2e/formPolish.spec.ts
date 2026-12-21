import { expect, test, type Page } from "@playwright/test";
import { addExpenseOpener, openDialog, waitForHydration } from "./helpers";

// UI review 2026-12-21, items 6, 12 and 13 (mockup "Dialogs (phone sheets)"):
// what only a browser can show. The markup itself is in the unit tests.
test.describe.configure({ mode: "parallel" });

async function createGroup(page: Page, currency: "MMK" | "USD" = "MMK") {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("Form polish");
  if (currency !== "MMK") {
    await page.getByRole("radio", { name: currency }).check();
  }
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
// keep their normal look (no red ring on each).
test("Paid by error: red legend and message, pills without a ring", async ({
  page,
}) => {
  await createGroup(page);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (MMK)").fill("5000");
  await dialog.getByRole("button", { name: "Add expense" }).click();

  const paidBy = dialog.getByRole("radiogroup", { name: "Paid by" });
  const message = paidBy.getByText("Error: Choose who paid");
  await expect(message).toBeVisible();
  const danger = await message.evaluate((el) => getComputedStyle(el).color);
  const legend = paidBy.locator("legend");
  expect(await legend.evaluate((el) => getComputedStyle(el).color)).toBe(
    danger,
  );
  const pills = paidBy.locator("label");
  await expect(pills).toHaveCount(2);
  for (const pill of await pills.all()) {
    expect(await pill.evaluate((el) => getComputedStyle(el).boxShadow)).toBe(
      "none",
    );
  }
});

// Item 6 (decision 7): Edit group shows the currency, read-only.
for (const currency of ["MMK", "USD"] as const) {
  test(`Edit group shows the ${currency} currency read-only`, async ({
    page,
  }) => {
    await createGroup(page, currency);
    const dialog = await openDialog(
      page,
      page.getByRole("button", { name: "Edit group" }),
      "Edit group",
    );
    await expect(dialog.getByText("Currency", { exact: true })).toBeVisible();
    await expect(
      dialog.getByText("Set when the group was made. It can't change."),
    ).toBeVisible();
    await expect(dialog.getByText(currency, { exact: true })).toBeVisible();
    // Only the name is a field.
    await expect(dialog.getByRole("textbox")).toHaveCount(1);
  });
}
