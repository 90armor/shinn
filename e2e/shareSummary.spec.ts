import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  openTab,
  pickDate,
  shortDayText,
  toast,
  steppedBack,
  utcDay,
} from "./helpers";

async function addMember(page: Page, name: string) {
  const members = await openTab(page, "Members");
  const dialog = await openDialog(
    page,
    members.getByRole("button", { name: "Add member" }),
    "Add member",
  );
  await dialog.getByLabel("Member name").fill(name);
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
}

test("Share summary: the latest expense with notes, all expenses, then who pays whom, copied as plain text", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/groups/new");
  await page.getByLabel("Group name").fill("E2E coffee");
  await page.getByRole("radio", { name: "MMK" }).check();
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  const link = `${baseURL}${new URL(page.url()).pathname}`;
  for (const name of ["Aung", "Bo Bo"]) await addMember(page, name);

  // No expense yet: nothing to share.
  await expect(page.getByRole("button", { name: "Share summary" })).toHaveCount(
    0,
  );

  // Aung pays 6,000: Aung 2,500 (Latte), Bo Bo 3,500 (Tea).
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("6,000");
  await add.getByLabel("Description (optional)").fill("Coffee");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await add
    .getByRole("radiogroup", { name: "Split" })
    .getByRole("radio", { name: "Exact amounts" })
    .check();
  const exact = add.getByRole("group", { name: "Exact amounts" });
  await exact.getByLabel("Aung", { exact: true }).fill("2,500");
  await exact.getByLabel("What Aung had (optional)").fill("Latte");
  await exact.getByLabel("Bo Bo", { exact: true }).fill("3,500");
  await exact.getByLabel("What Bo Bo had (optional)").fill("Tea");
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();

  // Then Bo Bo pays 1,000 for both, two days earlier: not the latest.
  const earlier = await openDialog(page, addExpenseOpener(page), "Add expense");
  await earlier.getByLabel("Amount (MMK)").fill("1,000");
  await earlier.getByLabel("Description (optional)").fill("ညစာ");
  await pickDate(earlier, utcDay(-2));
  await earlier
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Bo Bo" })
    .check();
  await earlier.getByRole("button", { name: "Add expense" }).click();
  await expect(earlier).toBeHidden();

  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Share summary" }),
    "Share summary",
  );
  const copy = dialog.getByRole("button", { name: "Copy text" });
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

  // Latest expense (the default). The date line is today's, so only its start.
  await copy.click();
  await expect(toast(page)).toHaveText("Summary copied");
  const expenseText = await clipboard();
  expect(expenseText).toMatch(/^COFFEE · \w{3} \d{1,2} \w{3}\n/);
  expect(expenseText).toContain(
    [
      "Aung paid 6,000 MMK",
      "━━━━━━━━━━━━━━",
      "Aung  2,500 · Latte (paid)",
      "Bo Bo  3,500 · Tea",
      "━━━━━━━━━━━━━━",
      `Split with Shinn · ${link}`,
    ].join("\n"),
  );
  await expect(dialog.getByText("Bo Bo  3,500 · Tea")).toBeVisible();

  // All expenses: newest first, the total, then what is left to pay
  // (Bo Bo: 3,500 of the coffee, less 500 Aung owes for the dinner).
  await dialog.getByRole("radio", { name: "All expenses" }).check();
  await copy.click();
  await expect(toast(page)).toHaveText("Summary copied");
  expect(await clipboard()).toMatch(
    new RegExp(
      [
        "^E2E COFFEE · all expenses \\(MMK\\)",
        "━+",
        "\\w{3} \\d{1,2} \\w{3}",
        "Coffee  6,000 · Aung paid",
        "",
        shortDayText(utcDay(-2)),
        "ညစာ  1,000 · Bo Bo paid",
        "━+",
        "Total  7,000",
        "━+",
        "Bo Bo → Aung  3,000",
        "1 payment settles everything\\.",
        "━+",
        `Split with Shinn · ${link}$`,
      ].join("\n"),
    ),
  );

  // Who pays whom: the preview switches, and the copy follows it.
  await dialog.getByRole("radio", { name: "Who pays" }).check();
  await copy.click();
  await expect(toast(page)).toHaveText("Summary copied");
  const balanceText = await clipboard();
  expect(balanceText).toMatch(/^E2E COFFEE · who pays whom \(MMK\)\n━/);
  expect(balanceText).toContain(
    [
      "Bo Bo → Aung  3,000",
      "━━━━━━━━━━━━━━",
      "1 payment settles everything.",
      "━━━━━━━━━━━━━━",
      `Split with Shinn · ${link}`,
    ].join("\n"),
  );

  // Close, then reopen: back on Latest expense, no status.
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await openDialog(
    page,
    page.getByRole("button", { name: "Share summary" }),
    "Share summary",
  );
  await expect(dialog.getByRole("radio", { name: "Latest" })).toBeChecked();
  // Its own status line (only the copy-by-hand fallback since the toasts).
  await expect(dialog.getByRole("status").first()).toHaveText("");
});
