import { expect, test, type Page } from "@playwright/test";
import {
  CONNECTION_FAILED,
  addExpenseOpener,
  expenseRowButton,
  isServerAction,
  openDialog,
  openExpenseDetail,
  openTab,
  toast,
  waitForHydration,
  steppedBack,
} from "./helpers";

// A deleted expense can be restored for 7 days: from the delete's toast, or
// from the list at the end of the Expenses tab. A deleted group too: from the
// toast, or from its link.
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
  await steppedBack(page);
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
  await steppedBack(page);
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

async function deleteGroup(page: Page, name: string) {
  const edit = await openDialog(
    page,
    page.getByRole("button", { name: "Edit group" }),
    "Edit group",
  );
  await edit.getByRole("button", { name: "Delete group…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete group?" });
  for (const name of ["Back", "Delete group"]) {
    await expect(
      confirm.getByRole("button", { name }).locator("svg"),
    ).toHaveCount(1);
  }
  await expect(confirm).toContainText(
    `“${name}” and all its members, expenses, payments and activity will be deleted for everyone with the link. You can restore it from the link for 7 days.`,
  );
  await confirm
    .getByRole("button", { name: "Delete group", exact: true })
    .click();
  await expect(page).toHaveURL(/\/$/);
}

const groupHeading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

test("a deleted group comes back with Undo on its toast, and its page works as before", async ({
  page,
}) => {
  const name = "E2E restore group toast";
  await groupWithLunch(page, name);
  const groupUrl = page.url();
  // Twice: the page left behind by the first delete is kept hidden by Next,
  // and must not act again when the group is opened again.
  for (let round = 0; round < 2; round++) {
    await deleteGroup(page, name);
    await expect(toast(page)).toContainText("Group deleted");
    await toast(page).getByRole("button", { name: "Undo" }).click();
    await expect(toast(page)).toHaveText("Group restored");
    await expect(page).toHaveURL(groupUrl);
    await expect(groupHeading(page, name)).toBeVisible();
    // splitEqually(6000, 2) = 3,000 each: Bo Bo pays Aung 3,000 MMK.
    await expect(whoPaysWhom(page)).toHaveText([/Bo Bo pays Aung 3,000 MMK/]);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Edit group" }),
    ).toBeEnabled();
  }
  // Back in this device's groups.
  await expect(page.getByRole("link", { name })).toHaveCount(1);
});

test("a deleted group's link offers Restore, once, to anyone who has it", async ({
  page,
  browser,
}) => {
  const name = "E2E restore group link";
  await groupWithLunch(page, name);
  const groupUrl = page.url().replace(/\?.*/, "");
  await deleteGroup(page, name);

  const context = await browser.newContext();
  const friend = await context.newPage();
  for (const one of [page, friend]) {
    await one.goto(groupUrl);
    await expect(groupHeading(one, "This group was deleted")).toBeVisible();
    await expect(one).toHaveTitle("Deleted group · Shinn");
    await expect(one.getByText(/You can restore it until \w/)).toBeVisible();
  }
  const restore = friend.getByRole("button", { name: "Restore group" });
  await waitForHydration(restore);
  await restore.click();
  await expect(toast(friend)).toHaveText("Group restored");
  await expect(groupHeading(friend, name)).toBeVisible();
  await expect(whoPaysWhom(friend)).toHaveText([/Bo Bo pays Aung 3,000 MMK/]);
  const activity = await openTab(friend, "Activity");
  await expect(activity.getByText(`Restored the group “${name}”`)).toHaveCount(
    1,
  );

  // The other open page's Restore comes too late: it says so, and shows the
  // group that is back.
  await page.getByRole("button", { name: "Restore group" }).click();
  await expect(toast(page)).toHaveText(
    "Error: Can't restore: already restored, or deleted more than 7 days ago.",
  );
  await expect(groupHeading(page, name)).toBeVisible();
  await context.close();
});

test("an Undo that fails puts the group back in the list, to restore it from its page", async ({
  page,
}) => {
  const name = "E2E restore group offline";
  await groupWithLunch(page, name);
  await deleteGroup(page, name);
  await expect(toast(page)).toContainText("Group deleted");
  await expect(page.getByRole("link", { name })).toHaveCount(0);

  // The action's request fails, as with no connection (posted from Home).
  await page.route("**/*", (route) =>
    isServerAction(route.request())
      ? route.abort("internetdisconnected")
      : route.continue(),
  );
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toHaveText(CONNECTION_FAILED);
  await page.unroute("**/*");

  await page.getByRole("main").getByRole("link", { name }).click();
  await expect(groupHeading(page, "This group was deleted")).toBeVisible();
  await page.getByRole("button", { name: "Restore group" }).click();
  await expect(groupHeading(page, name)).toBeVisible();
});

test("saving on a page whose group a friend deleted says the group is not found", async ({
  page,
  browser,
}) => {
  const name = "E2E deleted under an open page";
  await groupWithLunch(page, name);
  // Open while the friend deletes: no timed check runs behind a dialog.
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  const context = await browser.newContext();
  const friend = await context.newPage();
  await friend.goto(page.url());
  await deleteGroup(friend, name);
  await context.close();

  await add.getByLabel("Amount (MMK)").fill("500");
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add.getByRole("alert")).toHaveText("Error: Group not found");
});
