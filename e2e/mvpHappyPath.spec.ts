import { expect, test } from "@playwright/test";
import { addExpenseOpener, MINUS, openDialog, openTab } from "./helpers";

test("create a group, add members and an expense, then mark a line as paid", async ({
  page,
}) => {
  // Create group
  await page.goto("/");
  await page.getByRole("link", { name: "Create a group" }).click();
  await page.getByLabel("Group name").fill("E2E trip");
  await page.getByRole("radio", { name: "USD" }).check();
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "E2E trip" }),
  ).toBeVisible();

  // Add 3 members (a new group opens on the Members tab)
  const members = await openTab(page, "Members");
  for (const name of ["Aung", "Bo Bo", "Chit"]) {
    const dialog = await openDialog(
      page,
      members.getByRole("button", { name: "Add member" }),
      "Add member",
    );
    await dialog.getByLabel("Member name").fill(name);
    await dialog.getByRole("button", { name: "Add member" }).click();
    await expect(dialog).toBeHidden();
    await expect(members.getByText(name, { exact: true })).toBeVisible();
  }

  // Add one expense: USD 90.00 paid by Aung, shared by all 3 (the default)
  const expenseDialog = await openDialog(
    page,
    addExpenseOpener(page),
    "Add expense",
  );
  await expenseDialog.getByLabel("Amount (USD)").fill("90");
  await expenseDialog.getByLabel("Description (optional)").fill("Dinner");
  await expenseDialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  const sharedBy = expenseDialog
    .getByRole("group", { name: "Shared by" })
    .getByRole("checkbox");
  await expect(sharedBy).toHaveCount(3);
  for (const checkbox of await sharedBy.all()) {
    await expect(checkbox).toBeChecked();
  }
  await expenseDialog.getByRole("button", { name: "Add expense" }).click();
  await expect(expenseDialog).toBeHidden();

  // Balance. splitEqually(9000, 3): q = 3000, r = 0, so everyone's share is
  // USD 30.00 whatever the (random) id order. Nets: Aung +60.00, Bo Bo and
  // Chit -30.00. Both debtors pay Aung 30.00; the line order depends on the
  // ids, so the lines are checked as a set.
  const balance = page.getByRole("region", { name: "Who pays whom" });
  const lines = balance.getByRole("list", { name: "Who pays whom" });
  const perMember = async () =>
    (await openTab(page, "Members")).getByRole("list");
  const memberRow = async (name: string) =>
    (await perMember())
      .getByRole("listitem")
      .filter({ has: page.getByText(name, { exact: true }) });
  const boBoLine = lines.getByRole("button", {
    name: "Mark as paid: Bo Bo pays Aung USD 30.00",
    exact: true,
  });
  const chitLine = lines.getByRole("button", {
    name: "Mark as paid: Chit pays Aung USD 30.00",
    exact: true,
  });

  await expect(
    balance.getByRole("heading", { name: "2 payments settle everything" }),
  ).toBeVisible();
  await expect(lines.getByRole("listitem")).toHaveCount(2);
  await expect(
    lines.getByText("Bo Bo pays Aung 30.00 USD", { exact: true }),
  ).toBeVisible();
  await expect(
    lines.getByText("Chit pays Aung 30.00 USD", { exact: true }),
  ).toBeVisible();
  await expect(boBoLine).toBeVisible();
  await expect(chitLine).toBeVisible();
  await expect(await memberRow("Aung")).toContainText("is owed +USD 60.00");
  await expect(await memberRow("Bo Bo")).toContainText(
    `owes ${MINUS}USD 30.00`,
  );
  await expect(await memberRow("Chit")).toContainText(`owes ${MINUS}USD 30.00`);

  // Mark Bo Bo's line as paid: Bo Bo 0, Aung +30.00, one line left.
  const settleDialog = await openDialog(page, boBoLine, "Mark as paid?");
  await expect(
    settleDialog.getByText(
      "Bo Bo paid Aung USD 30.00. You can undo it under Payments.",
    ),
  ).toBeVisible();
  await settleDialog
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect(settleDialog).toBeHidden();

  // The line is gone, and the rest is checked too: with from/to swapped the
  // line would also vanish (replaced by "Bo Bo pays Aung 60.00 USD").
  await expect(boBoLine).toHaveCount(0);
  await expect(lines.getByRole("listitem")).toHaveCount(1);
  await expect(chitLine).toBeVisible();
  await expect(await memberRow("Aung")).toContainText("is owed +USD 30.00");
  await expect(await memberRow("Bo Bo")).toContainText("settled up USD 0.00");
  await expect(await memberRow("Chit")).toContainText(`owes ${MINUS}USD 30.00`);

  // Activity log: every change above, newest first, written by the same
  // Server Actions and shown after each refresh().
  const activity = (await openTab(page, "Activity")).getByRole("listitem");
  await expect(activity).toHaveCount(6);
  await expect(activity).toContainText([
    "Recorded a payment: Bo Bo paid Aung USD 30.00",
    "Added expense “Dinner” USD 90.00 — paid by Aung, shared by 3",
    "Added member Chit",
    "Added member Bo Bo",
    "Added member Aung",
    "Created the group “E2E trip”",
  ]);
  await expect(activity.first()).toContainText("just now");
});
