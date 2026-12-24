import { expect, test } from "@playwright/test";
import {
  addExpenseOpener,
  dayText,
  failActions,
  openDialog,
  openEditExpense,
  openTab,
  pickDate,
  utcDay,
  waitForHydration,
} from "./helpers";

test("Activity shows what an edit changed; Show older reaches the first entry, survives a failed request and stays after a later change", async ({
  page,
}) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E activity");
  await page.getByRole("radio", { name: "MMK" }).check();
  const names = ["Aung", "Su"];
  for (let i = names.length; i < 21; i++) names.push(`Friend ${i}`);
  for (const name of names) {
    await box.fill(name);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);

  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("9000");
  await add.getByLabel("Description (optional)").fill("Taxi");
  await add.getByRole("radio", { name: "Su", exact: true }).check();
  await pickDate(add, utcDay(-3));
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();

  const expenses = await openTab(page, "Expenses");
  const edit = await openEditExpense(page, expenses, "Taxi");
  await edit.getByRole("radio", { name: "Aung", exact: true }).check();
  await pickDate(edit, utcDay(-2));
  await edit.getByRole("checkbox", { name: "Su", exact: true }).uncheck();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();

  const activity = await openTab(page, "Activity");
  const rows = activity.getByRole("listitem");
  const changes = rows.first().getByRole("definition");
  await expect(rows.first()).toContainText("Edited expense “Taxi”");
  await expect(changes).toHaveText([
    `${dayText(utcDay(-3))} → ${dayText(utcDay(-2))}`,
    "Su → Aung",
    "21 → 20 people (Su removed)",
  ]);

  // 24 entries: the group, 21 members, the expense and its edit.
  const created = activity.getByText("Created the group “E2E activity”");
  await expect(rows).toHaveCount(20);
  await expect(created).toHaveCount(0);

  const older = activity.getByRole("button", { name: "Show older" });
  const online = await failActions(page);
  await older.click();
  await expect(activity.getByRole("alert")).toContainText(
    "Error: Couldn’t load older changes.",
  );
  await online();

  await older.press("Enter");
  await expect(rows).toHaveCount(24);
  await expect(created).toBeVisible();
  await expect(activity.getByRole("alert")).toHaveCount(0);
  // The button is gone, and the focus is on the first entry it added.
  await expect(older).toHaveCount(0);
  await expect(rows.nth(20).locator(":focus")).toHaveCount(1);

  // A later change refreshes the page: it comes on top, the rest stays.
  const again = await openEditExpense(
    page,
    await openTab(page, "Expenses"),
    "Taxi",
  );
  await again.getByLabel("Amount (MMK)").fill("9500");
  await again.getByRole("button", { name: "Save" }).click();
  await expect(again).toBeHidden();
  await openTab(page, "Activity");
  await expect(rows).toHaveCount(25);
  await expect(changes).toHaveText(["9,000 → 9,500 MMK"]);
  await expect(created).toBeVisible();
  await expect(older).toHaveCount(0);
});
