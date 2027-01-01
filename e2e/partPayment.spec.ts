import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  CONNECTION_FAILED,
  failActions,
  markPaid,
  openDialog,
  openTab,
  steppedBack,
  toast,
  waitForHydration,
} from "./helpers";

// "Paid only part of it…": what stays to pay, the limit, and the draft.
test.describe.configure({ mode: "parallel" });
test.use({ viewport: { width: 375, height: 812 } });

const CHECK_MS = 15_000; // KeepGroupCurrent

/** Aung pays `amount` for everyone, so each of the others owes Aung. */
async function createGroup(page: Page, others: string[], amount: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E part payment");
  await page.getByRole("radio", { name: "MMK" }).check();
  for (const member of ["Aung", ...others]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (MMK)").fill(amount);
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
}

const opener = (page: Page) =>
  page.getByRole("button", { name: "Paid only part of it…" });
const openPart = (page: Page) =>
  openDialog(page, opener(page), "Record a part payment");
const lines = (page: Page): Locator =>
  page.getByRole("list", { name: "Who pays whom" }).getByRole("listitem");
const left = (dialog: Locator) =>
  dialog.getByText("Left after this").locator("..");

test("pays 30,000 of 55,167: the rest stays to pay, and Undo takes it back", async ({
  page,
}) => {
  // splitEqually(165501, 3) = 55,167 each; 55,167 - 30,000 = 25,167.
  await createGroup(page, ["Mya", "Su"], "165501");
  await page
    .getByRole("region", { name: "Who are you?" })
    .getByRole("button", { name: "Mya", exact: true })
    .click();
  await expect(page.getByText("You owe")).toBeVisible();

  const dialog = await openPart(page);
  // Mya is this device's user and pays one line, so it starts chosen.
  await expect(dialog.getByRole("radio", { name: "Mya → Aung" })).toBeChecked();
  await expect(left(dialog)).toContainText("–");
  await dialog.getByLabel("Amount paid (MMK)").fill("30000");
  await expect(left(dialog)).toContainText("25,167 MMK");
  await dialog.getByRole("button", { name: "Save payment" }).click();

  await expect(dialog).toBeHidden();
  await expect(toast(page)).toContainText("Mya paid Aung 30,000 MMK");
  await expect(lines(page).filter({ hasText: "Mya" })).toContainText(
    "Mya pays Aung 25,167 MMK",
  );
  await expect(lines(page).filter({ hasText: "Su" })).toContainText(
    "Su pays Aung 55,167 MMK",
  );
  await expect(
    page.getByRole("button", { name: /You owe 25,167 MMK/ }),
  ).toBeVisible();
  const payments = await openTab(page, "Payments");
  await expect(payments.getByRole("listitem")).toContainText("30,000 MMK");

  await toast(page).getByRole("button", { name: "Undo" }).click();
  // On phones the payment lines are on the Expenses screen.
  await openTab(page, "Expenses");
  await expect(lines(page).filter({ hasText: "Mya" })).toContainText(
    "Mya pays Aung 55,167 MMK",
  );

  // The next one starts blank.
  await openPart(page);
  await expect(dialog.getByLabel("Amount paid (MMK)")).toHaveValue("");
  await expect(dialog.getByRole("radio", { name: "Mya → Aung" })).toBeChecked();
});

test("asks who paid, refuses more than the line, and keeps what was entered", async ({
  page,
}) => {
  // splitEqually(165501, 3) = 55,167 each; 55,167 - 5,167 = 50,000.
  await createGroup(page, ["Mya", "Su"], "165501");
  const dialog = await openPart(page);
  const amount = dialog.getByLabel("Amount paid (MMK)");
  const save = dialog.getByRole("button", { name: "Save payment" });
  const errors = dialog.getByText(/^Error: /);
  // Who paid is corrected; the blank amount still is not.
  await save.click();
  await expect(errors).toHaveCount(2);
  await dialog.getByRole("radio", { name: "Mya → Aung" }).check();
  await expect(errors).toHaveCount(1);
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
  await page.reload();
  await openPart(page);

  await amount.fill("300000");
  await save.click();
  await expect(dialog.getByText("Error: Choose who paid")).toBeVisible();
  await expect(amount).toHaveValue("300,000");

  // Each error goes once what it is about is changed.
  await dialog.getByRole("radio", { name: "Su → Aung" }).check();
  await expect(errors).toHaveCount(0);
  await save.click();
  await expect(
    dialog.getByText("Error: Enter 55,167 MMK or less"),
  ).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Su → Aung" })).toBeChecked();
  await expect(amount).toHaveValue("300,000");
  await amount.fill("5000");
  await expect(errors).toHaveCount(0);
  await amount.fill("300000");
  await expect(errors).toBeVisible();

  // Closed and opened again: the draft stays, its error does not.
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
  await openPart(page);
  await expect(dialog.getByText("Error:")).toHaveCount(0);
  await expect(amount).toHaveValue("300,000");
  await expect(dialog.getByRole("radio", { name: "Su → Aung" })).toBeChecked();

  // No connection: said in the form, and trying again saves it.
  const reconnect = await failActions(page);
  await amount.fill("5167");
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText(CONNECTION_FAILED);
  await expect(amount).toHaveValue("5,167");
  await reconnect();
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(lines(page).filter({ hasText: "Su" })).toContainText(
    "50,000 MMK",
  );
});

test("the picked line is paid meanwhile: the only one left can still be paid", async ({
  page,
}) => {
  // splitEqually(3000, 3) = 1,000 each; 1,000 - 400 = 600.
  await createGroup(page, ["Mya", "Su"], "3000");
  const dialog = await openPart(page);
  await dialog.getByRole("radio", { name: "Su → Aung" }).check();
  await dialog.getByLabel("Amount paid (MMK)").fill("700");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
  await markPaid(lines(page).filter({ hasText: "Su" }).getByRole("button"));
  await expect(lines(page)).toHaveCount(1);

  await openPart(page);
  await expect(dialog.getByText("Mya pays Aung")).toBeVisible();
  // 700 was typed for Su's line.
  await expect(dialog.getByLabel("Amount paid (MMK)")).toHaveValue("");
  await dialog.getByLabel("Amount paid (MMK)").fill("400");
  await expect(left(dialog)).toContainText("600 MMK");
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await expect(dialog).toBeHidden();
  await expect(lines(page)).toContainText("Mya pays Aung 600 MMK");
});

for (const [name, me] of [
  ["the line it started on", "Mya"],
  ["a line, before anyone was chosen", null],
] as const) {
  test(`an amount typed for ${name} is dropped when that line is paid meanwhile`, async ({
    page,
  }) => {
    await createGroup(page, ["Mya", "Su"], "3000");
    if (me) {
      await page
        .getByRole("region", { name: "Who are you?" })
        .getByRole("button", { name: me, exact: true })
        .click();
    }
    const dialog = await openPart(page);
    await expect(dialog.getByRole("radio", { checked: true })).toHaveCount(
      me ? 1 : 0,
    );
    await dialog.getByLabel("Amount paid (MMK)").fill("700");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await steppedBack(page);
    await markPaid(lines(page).filter({ hasText: "Mya" }).getByRole("button"));
    await expect(lines(page)).toHaveCount(1);

    await openPart(page);
    await expect(dialog.getByText("Su pays Aung")).toBeVisible();
    await expect(dialog.getByLabel("Amount paid (MMK)")).toHaveValue("");
  });
}

test("an amount kept in the form is dropped when a friend records a payment on that line", async ({
  page,
}) => {
  await page.clock.install();
  // splitEqually(2000, 2) = 1,000 each; 1,000 - 400 = 600.
  await createGroup(page, ["Mya"], "2000");
  const dialog = await openPart(page);
  await dialog.getByLabel("Amount paid (MMK)").fill("400");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);

  const friend = await page.context().newPage();
  await friend.goto(page.url());
  const theirs = await openPart(friend);
  await theirs.getByLabel("Amount paid (MMK)").fill("400");
  await theirs.getByRole("button", { name: "Save payment" }).click();
  await expect(lines(friend)).toContainText("600 MMK");
  await friend.close();

  await page.clock.runFor(CHECK_MS);
  await expect(lines(page)).toContainText("600 MMK");
  // Kept, it would be recorded twice: this page has now seen the payment.
  await openPart(page);
  await expect(dialog.getByLabel("Amount paid (MMK)")).toHaveValue("");
});

test("a page that has not seen the payment records nothing, and says so", async ({
  page,
}) => {
  // splitEqually(2000, 2) = 1,000 each; 1,000 - 400 = 600.
  await createGroup(page, ["Mya"], "2000");
  const old = await page.context().newPage();
  await old.goto(page.url());
  const oldDialog = await openPart(old);

  const dialog = await openPart(page);
  await dialog.getByLabel("Amount paid (MMK)").fill("400");
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await expect(lines(page)).toContainText("600 MMK");

  await oldDialog.getByLabel("Amount paid (MMK)").fill("400");
  await oldDialog.getByRole("button", { name: "Save payment" }).click();
  await expect(oldDialog).toBeHidden();
  await expect(toast(old)).toContainText("Not saved: a payment between");
  await expect(toast(old).getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect(lines(old)).toContainText("600 MMK");
  const payments = await openTab(old, "Payments");
  await expect(payments.getByRole("listitem")).toHaveCount(1);
});

test("the last line paid in full from the dialog: the focus goes to the heading", async ({
  page,
}) => {
  // splitEqually(2000, 2) = 1,000 each, so 1,000 leaves 0.
  await createGroup(page, ["Mya"], "2000");
  const dialog = await openPart(page);
  // One line: nothing to choose.
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog.getByText("Mya pays Aung")).toBeVisible();
  await dialog.getByLabel("Amount paid (MMK)").fill("1000");
  await expect(left(dialog)).toHaveText(/this0 MMK$/);

  // Mya was removed elsewhere meanwhile: a made-up id gets the same answer.
  // There are no pills to hold the error, so it is at the top.
  const from = dialog.locator('input[name="fromId"]');
  const mya = await from.inputValue();
  await from.evaluate((input: HTMLInputElement) => {
    input.value = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
  });
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Error: Choose a member of this group",
  );
  await from.evaluate((input: HTMLInputElement, id) => {
    input.value = id;
  }, mya);
  await dialog.getByRole("button", { name: "Save payment" }).click();
  const heading = page.getByRole("heading", { name: "Everyone is settled up" });
  await expect(heading).toBeFocused();
  await expect(opener(page)).toHaveCount(0);
  await steppedBack(page);
});
