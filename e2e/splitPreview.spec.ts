import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  expenseRowButton,
  openDialog,
  openEditExpense,
  openExpenseDetail,
  openTab,
  waitForHydration,
} from "./helpers";

// Each person's part before saving (useSplitPreview). The amounts and words
// are unit-tested (splitPreview.test.ts); here: the fields are read as they
// are typed in, after a save and on Edit, and the layout on a small phone.

async function createGroup(page: Page, members: readonly string[]) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E preview");
  await page.getByRole("radio", { name: "MMK" }).check();
  for (const name of members) {
    await box.fill(name);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
}

const mode = (dialog: Locator, name: string) =>
  dialog
    .getByRole("radiogroup", { name: "Split" })
    .getByRole("radio", { name });

test("shows each person's part while typing, saves the same, then starts clean", async ({
  page,
}) => {
  await createGroup(page, ["Aung", "Bo Bo", "Chit"]);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  const amount = dialog.getByLabel("Amount (MMK)");
  const sharedBy = dialog.getByRole("group", { name: "Shared by" });
  const exact = dialog.getByRole("group", { name: "Exact amounts" });
  const shares = dialog.getByRole("group", { name: "Shares" });
  const each = sharedBy.getByText(/each$/);

  // Equally: 135,000 / 3, then / 2.
  await expect(each).toHaveCount(0);
  await amount.pressSequentially("135000");
  await expect(each).toHaveText("45,000 MMK each");
  await sharedBy.getByRole("checkbox", { name: "Chit" }).uncheck();
  await expect(each).toHaveText("67,500 MMK each");
  // Playwright focuses a field with the caret at its start.
  await amount.press("End");
  await amount.press("Backspace");
  await expect(each).toHaveText("6,750 MMK each");
  await amount.press("0");

  // Exact amounts.
  await mode(dialog, "Exact amounts").check();
  const boBo = exact.getByLabel("Bo Bo", { exact: true });
  await expect(exact.getByText("135,000 MMK left")).toBeVisible();
  await exact.getByLabel("Aung", { exact: true }).pressSequentially("70000");
  await boBo.pressSequentially("64000");
  await expect(exact.getByText("1,000 MMK left")).toBeVisible();
  await boBo.fill("67000");
  await expect(exact.getByText("2,000 MMK over")).toBeVisible();
  await boBo.fill("65000");
  await expect(exact.getByText("Adds up")).toBeVisible();

  // Shares: everyone starts at 1; the amount describes the box.
  // splitByShares(135,000): 1 : 1 : 1, then 2 : 1.
  await mode(dialog, "Shares").check();
  const share = (name: string) => shares.getByLabel(name, { exact: true });
  for (const name of ["Aung", "Bo Bo", "Chit"]) {
    await expect(share(name)).toHaveValue("1");
    await expect(share(name)).toHaveAccessibleDescription("45,000 MMK");
  }
  // A tap on the box, then 2: it replaces the 1.
  await share("Aung").click();
  await page.keyboard.type("2");
  await expect(share("Aung")).toHaveValue("2");
  await share("Chit").fill("");
  await expect(share("Aung")).toHaveAccessibleDescription("90,000 MMK");
  await expect(share("Bo Bo")).toHaveAccessibleDescription("45,000 MMK");
  await expect(share("Chit")).toHaveAccessibleDescription("Not sharing");

  // A failed save (no payer) keeps the shares and their amounts.
  const add = dialog.getByRole("button", { name: "Add expense" });
  await add.click();
  await expect(dialog.getByText("Error: Choose who paid")).toBeVisible();
  await expect(share("Chit")).toHaveValue("");
  await expect(share("Aung")).toHaveAccessibleDescription("90,000 MMK");

  await dialog.getByLabel("Description (optional)").fill("Dinner");
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Bo Bo" })
    .check();
  await add.click();
  await expect(dialog).toBeHidden();
  const expenses = await openTab(page, "Expenses");
  await expect(expenseRowButton(expenses, "Dinner")).toBeVisible();
  const detail = await openExpenseDetail(page, expenses, "Dinner");
  await expect(detail.getByRole("listitem")).toHaveText([
    /Aung\s*2 shares\s*90,000 MMK/,
    /Bo Bo\s*1 share\s*45,000 MMK/,
  ]);
  await detail.getByRole("button", { name: "Close" }).click();
  await expect(detail).toBeHidden();

  // Edit shows the saved split's parts before anything is typed.
  const edit = await openEditExpense(page, expenses, "Dinner");
  const saved = edit
    .getByRole("group", { name: "Shares" })
    .getByLabel("Aung", { exact: true });
  await expect(saved).toHaveValue("2");
  await expect(saved).toHaveAccessibleDescription("90,000 MMK");
  await edit.getByRole("button", { name: "Close" }).click();
  await expect(edit).toBeHidden();

  // The next Add expense: no amount, nothing left over from the last one.
  await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(amount).toHaveValue("");
  await expect(each).toHaveCount(0);
  await amount.fill("300");
  await expect(each).toHaveText("100 MMK each");
  await mode(dialog, "Shares").check();
  await expect(share("Chit")).toHaveValue("1");
});

test("a draft counts a member added after it was closed", async ({ page }) => {
  await createGroup(page, ["Aung", "Bo Bo"]);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (MMK)").fill("300");
  await expect(dialog.getByText("150 MMK each")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();

  const members = await openTab(page, "Members");
  const add = await openDialog(
    page,
    members.getByRole("button", { name: "Add member" }),
    "Add member",
  );
  await add.getByLabel("Member name").fill("Chit");
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(add).toBeHidden();

  await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(dialog.getByText("100 MMK each")).toBeVisible();
});

test("on a small phone nothing is cut, and the amount left stays in view in a long list", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const names = ["Aung", "Bo Bo", "Chit", "Daw Mya", "Ei", "Hla", "Ko Lin"];
  await createGroup(page, names);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (MMK)").fill("100000000");
  // splitEqually: 100,000,000 / 7 = 14,285,714, remainder 2.
  const noSideScroll = async () =>
    expect(
      await dialog.evaluate((el) =>
        [el, ...el.querySelectorAll("div, fieldset, p")]
          .filter((box) => box.scrollWidth > box.clientWidth + 1)
          .filter((box) => getComputedStyle(box).overflowX !== "visible")
          .map((box) => box.className),
      ),
    ).toEqual([]);
  await expect(
    dialog.getByText("14,285,714 or 14,285,715 MMK each"),
  ).toBeVisible();
  await noSideScroll();

  await mode(dialog, "Shares").check();
  const shares = dialog.getByRole("group", { name: "Shares" });
  await shares.getByLabel("Aung", { exact: true }).fill("100");
  await noSideScroll();

  await mode(dialog, "Exact amounts").check();
  const exact = dialog.getByRole("group", { name: "Exact amounts" });
  const last = exact.getByLabel("Ko Lin", { exact: true });
  await last.scrollIntoViewIfNeeded();
  await last.fill("40000000");
  const left = exact.getByText("60,000,000 MMK left");
  await expect(left).toBeInViewport({ ratio: 1 });
  await noSideScroll();
  // Going back up with Shift+Tab, a focused field never sits under it.
  const line = (await left.boundingBox())!;
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Shift+Tab");
    const top = await page.evaluate(
      () => document.activeElement!.getBoundingClientRect().top,
    );
    expect(top).toBeGreaterThanOrEqual(line.y + line.height);
  }
});
