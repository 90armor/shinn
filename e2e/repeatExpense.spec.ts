import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  dateField,
  dayText,
  openDialog,
  openTab,
  pickDate,
  shortDayText,
  utcDay,
  steppedBack,
} from "./helpers";

// Browser time zone UTC, so the browser's today is utcDay(0).
test.use({ timezoneId: "UTC" });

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

test("Repeat…: lists one row per description and adds the picked one again, filled in and dated today", async ({
  page,
}) => {
  await page.goto("/groups/new");
  await page.getByLabel("Group name").fill("E2E repeat");
  await page.getByRole("radio", { name: "MMK" }).check();
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  for (const name of ["Aung", "Bo Bo"]) await addMember(page, name);

  // No expense yet: nothing to repeat.
  const repeat = page.getByRole("button", { name: "Repeat…" });
  await expect(repeat).toHaveCount(0);

  // Three days ago Aung paid 6,000 for coffee: Aung 2,500 (Latte), Bo Bo 3,500 (Tea).
  const past = utcDay(-3);
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("6,000");
  await add.getByLabel("Description (optional)").fill("Coffee");
  await pickDate(add, past);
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

  // Then a "coffee" (same description, other case) and a taxi, both older.
  for (const [amount, description] of [
    ["1,000", "coffee"],
    ["2,000", "Taxi"],
  ]) {
    const dialog = await openDialog(
      page,
      addExpenseOpener(page),
      "Add expense",
    );
    await dialog.getByLabel("Amount (MMK)").fill(amount);
    await dialog.getByLabel("Description (optional)").fill(description);
    await pickDate(dialog, utcDay(-5));
    await dialog
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Bo Bo" })
      .check();
    await dialog.getByRole("button", { name: "Add expense" }).click();
    await expect(dialog).toBeHidden();
  }

  // One row per description, the newest copy first: Coffee (6,000), Taxi.
  const list = await openDialog(page, repeat, "Repeat an expense");
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Coffee");
  await expect(rows.nth(0)).toContainText(`Aung paid · ${dayText(past)}`);
  await expect(rows.nth(0)).toContainText("6,000");
  await expect(rows.nth(1)).toContainText("Taxi");

  // Picking Coffee opens Add expense filled in from it, dated today.
  await rows.nth(0).getByRole("button").click();
  await expect(list).toBeHidden();
  const filled = page.getByRole("dialog", { name: "Add expense" });
  await expect(filled).toBeVisible();
  await expect(filled.getByLabel("Amount (MMK)")).toHaveValue("6,000");
  await expect(filled.getByLabel("Description (optional)")).toHaveValue(
    "Coffee",
  );
  await expect(dateField(filled)).toHaveAccessibleName(
    `Date ${dayText(utcDay(0))}`,
  );
  await expect(
    filled
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Aung" }),
  ).toBeChecked();
  await expect(
    filled
      .getByRole("radiogroup", { name: "Split" })
      .getByRole("radio", { name: "Exact amounts" }),
  ).toBeChecked();
  const rowsFilled = filled.getByRole("group", { name: "Exact amounts" });
  await expect(rowsFilled.getByLabel("Bo Bo", { exact: true })).toHaveValue(
    "3,500",
  );
  await expect(rowsFilled.getByLabel("What Bo Bo had (optional)")).toHaveValue(
    "Tea",
  );

  // Changed before saving: Bo Bo had a coffee this time, 4,000 in all.
  await filled.getByLabel("Amount (MMK)").fill("4,000");
  await rowsFilled.getByLabel("Bo Bo", { exact: true }).fill("1,500");
  await rowsFilled.getByLabel("What Bo Bo had (optional)").fill("Coffee");
  await filled.getByRole("button", { name: "Add expense" }).click();
  await expect(filled).toBeHidden();

  // A new expense, today, at the top; the old one is unchanged.
  const expenses = await openTab(page, "Expenses");
  const items = expenses.getByRole("listitem");
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toContainText("Coffee");
  await expect(expenses.getByRole("heading", { level: 3 }).first()).toHaveText(
    `Today · ${shortDayText(utcDay(0))}`,
  );
  // Each part and note is in the expense's detail view.
  const coffee = await openDialog(
    page,
    items.nth(0).getByRole("button"),
    "Coffee",
  );
  await expect(coffee.getByRole("listitem").nth(1)).toHaveText(
    /^BBBo Bo\s*Coffee\s*1,500 MMK/,
  );
  await coffee.getByRole("button", { name: "Close" }).click();
  await expect(coffee).toBeHidden();
  await expect(items.nth(1)).toContainText("Coffee");
  const older = await openDialog(
    page,
    items.nth(1).getByRole("button"),
    "Coffee",
  );
  await expect(older).toContainText(dayText(past));
  await expect(older.getByRole("listitem").nth(1)).toHaveText(
    /^BBBo Bo\s*Tea\s*3,500 MMK/,
  );
  await older.getByRole("button", { name: "Close" }).click();

  // A plain Add expense after a repeat starts blank, dated today.
  const blank = await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(blank.getByLabel("Amount (MMK)")).toHaveValue("");
  await expect(blank.getByLabel("Description (optional)")).toHaveValue("");
});
