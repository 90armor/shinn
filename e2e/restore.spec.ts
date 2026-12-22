import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  expenseRowButton,
  openDialog,
  openExpenseDetail,
  openTab,
  toast,
  waitForHydration,
} from "./helpers";

// A deleted expense can be restored for 7 days: from the delete's toast, or
// from the list at the end of the Expenses tab.
test.describe.configure({ mode: "parallel" });

async function groupWithLunch(page: Page, name: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: "MMK" }).check();
  for (const member of ["Aung", "Bo Bo"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("6000");
  await add.getByLabel("Description (optional)").fill("Lunch");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
}

async function deleteLunch(page: Page) {
  const expenses = await openTab(page, "Expenses");
  const detail = await openExpenseDetail(page, expenses, "Lunch");
  await detail.getByRole("button", { name: "Delete…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete expense?" });
  await expect(confirm).toContainText(
    "“Lunch” 6,000 MMK will be removed from this group and the balance. You can restore it for 7 days.",
  );
  await confirm.getByRole("button", { name: "Delete expense" }).click();
  await expect(confirm).toBeHidden();
  await expect(expenseRowButton(expenses, "Lunch")).toHaveCount(0);
  return expenses;
}

const whoPaysWhom = (page: Page) =>
  page.getByRole("list", { name: "Who pays whom" }).getByRole("listitem");

test("a deleted expense comes back with Undo on its toast", async ({
  page,
}) => {
  await groupWithLunch(page, "E2E restore from toast");
  // splitEqually(6000, 2) = 3,000 each: Bo Bo pays Aung 3,000 MMK.
  await expect(whoPaysWhom(page)).toHaveText([/Bo Bo pays Aung 3,000 MMK/]);

  const expenses = await deleteLunch(page);
  await expect(toast(page)).toContainText("Expense deleted");
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toHaveText("Expense restored");
  await expect(expenseRowButton(expenses, "Lunch")).toHaveCount(1);
  await expect(whoPaysWhom(page)).toHaveText([/Bo Bo pays Aung 3,000 MMK/]);
});

test("a deleted expense comes back from the Expenses tab's list, once", async ({
  page,
}) => {
  await groupWithLunch(page, "E2E restore from list");
  // splitEqually(6000, 2) = 3,000 each: Bo Bo pays Aung 3,000 MMK.
  await deleteLunch(page);
  // With no expense left the page is back at Get started, whose tabs open on
  // Members: the list is in Expenses, under "No expenses yet."
  const expenses = await openTab(page, "Expenses");
  await expect(expenses).toContainText("No expenses yet.");

  const deletedList = expenses.getByRole("list", {
    name: "Deleted in the last 7 days",
  });
  await expect(deletedList.getByRole("listitem")).toHaveCount(1);
  await expect(deletedList).toContainText("Lunch");
  await expect(deletedList).toContainText("6,000 MMK");
  await deletedList.getByRole("button", { name: "Restore: Lunch" }).click();
  await expect(toast(page)).toHaveText("Expense restored");
  await expect(expenseRowButton(expenses, "Lunch")).toHaveCount(1);
  await expect(deletedList).toHaveCount(0);
  await expect(whoPaysWhom(page)).toHaveText([/Bo Bo pays Aung 3,000 MMK/]);

  const activity = await openTab(page, "Activity");
  await expect(activity.getByText(/^Restored expense “Lunch”/)).toHaveCount(1);
});
