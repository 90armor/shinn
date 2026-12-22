import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  expenseRowButton,
  openDialog,
  openEditExpense,
  openTab,
  waitForHydration,
} from "./helpers";

// Commas while typing an amount (amountTyping.ts). The rules are unit-tested;
// here: the browser's caret, clipboard, undo and composition events.

async function createGroup(page: Page) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E typing");
  await page.getByRole("radio", { name: "MMK" }).check();
  for (const name of ["Aung", "Bo Bo"]) {
    await box.fill(name);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
}

/** The field's text with its caret: "1,239|,456". */
async function expectField(field: Locator, expected: string) {
  await expect
    .poll(() =>
      field.evaluate((el: HTMLInputElement) => {
        const caret = el.selectionStart ?? 0;
        return `${el.value.slice(0, caret)}|${el.value.slice(caret)}`;
      }),
    )
    .toBe(expected);
}

test("an amount gets its commas while typing, keeps the caret, and saves", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createGroup(page);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  const amount = dialog.getByLabel("Amount (MMK)");
  const paste = async (text: string) => {
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await amount.press("ControlOrMeta+v");
  };

  await amount.pressSequentially("123456");
  await expectField(amount, "123,456|");
  // A digit in the middle: the caret stays after it.
  for (let i = 0; i < 4; i++) await amount.press("ArrowLeft");
  await amount.press("9");
  await expectField(amount, "1,239|,456");
  // Over a comma, Backspace and Delete take the digit next to it.
  await amount.press("ArrowRight");
  await amount.press("Backspace");
  await expectField(amount, "123|,456");
  await amount.press("Delete");
  await expectField(amount, "12,3|56");

  await amount.press("ControlOrMeta+a");
  await paste("45000");
  await expectField(amount, "45,000|");
  // Maybe a decimal comma: never read as 1,250.
  await amount.press("ControlOrMeta+a");
  await paste("12,50");
  await expectField(amount, "12,50|");

  // Exact amounts and Shares, with Burmese digits.
  const split = dialog.getByRole("radiogroup", { name: "Split" });
  await split.getByRole("radio", { name: "Shares" }).check();
  const share = dialog
    .getByRole("group", { name: "Shares" })
    .getByLabel("Aung", { exact: true });
  // It starts at 1; a tap selects that, so the digit replaces it.
  await share.click();
  await share.pressSequentially("၂");
  await expect(share).toHaveValue("2");
  await split.getByRole("radio", { name: "Exact amounts" }).check();
  const exact = dialog.getByRole("group", { name: "Exact amounts" });
  const aung = exact.getByLabel("Aung", { exact: true });
  const boBo = exact.getByLabel("Bo Bo", { exact: true });
  await aung.pressSequentially("၃၀၀၀၀");
  await expect(aung).toHaveValue("30,000");
  await boBo.pressSequentially("15000");
  await expect(boBo).toHaveValue("15,000");

  await amount.press("ControlOrMeta+a");
  await amount.pressSequentially("၄၅၀၀၀");
  await expectField(amount, "45,000|");
  await dialog.getByLabel("Description (optional)").fill("Dinner");
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();

  const expenses = await openTab(page, "Expenses");
  await expect(expenseRowButton(expenses, "Dinner")).toContainText("45,000");
  // Edit starts with the commas.
  const edit = await openEditExpense(page, expenses, "Dinner");
  await expect(edit.getByLabel("Amount (MMK)")).toHaveValue("45,000");
  await expect(
    edit
      .getByRole("group", { name: "Exact amounts" })
      .getByLabel("Aung", { exact: true }),
  ).toHaveValue("30,000");
});

test("undo never mixes old and new digits in an amount", async ({ page }) => {
  await createGroup(page);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  const amount = dialog.getByLabel("Amount (MMK)");
  await amount.pressSequentially("1234.56");
  await amount.press("ControlOrMeta+a");
  await amount.press("Backspace");
  await amount.pressSequentially("1234");
  // Without the block in amountTyping.ts this gives 12,341,234.56.
  await amount.press("ControlOrMeta+z");
  await expectField(amount, "1,234|");
  // The browser keeps one undo history for the page, so from another field too.
  const description = dialog.getByLabel("Description (optional)");
  await description.focus();
  await description.press("ControlOrMeta+z");
  await expect(amount).toHaveValue("1,234");
  await description.pressSequentially("Tea");
  for (let i = 0; i < 4; i++) await description.press("ControlOrMeta+z");
  await expect(amount).toHaveValue("1,234");
});

// An input method that composes text (some Burmese keyboards): formatted once
// the composition ends, not in the middle of it. CDP: Playwright has no API.
test("composed Burmese digits are formatted when the composition ends", async ({
  page,
  context,
}) => {
  await createGroup(page);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  const amount = dialog.getByLabel("Amount (MMK)");
  await amount.focus();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", {
    text: "၄၅၀၀",
    selectionStart: 4,
    selectionEnd: 4,
  });
  await expectField(amount, "၄၅၀၀|");
  await cdp.send("Input.insertText", { text: "၄၅၀၀" });
  await expectField(amount, "4,500|");
  // The split preview reads the finished number, not "4,500၀".
  await cdp.send("Input.imeSetComposition", {
    text: "၀",
    selectionStart: 1,
    selectionEnd: 1,
  });
  await cdp.send("Input.insertText", { text: "၀" });
  await expectField(amount, "45,000|");
  // 45,000 between two.
  await expect(dialog.getByText("22,500 MMK each")).toBeVisible();
});
