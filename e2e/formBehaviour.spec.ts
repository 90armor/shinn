import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  debtLine,
  addExpenseOpener,
  countServerActions,
  dateField,
  dayText,
  expenseRowButton,
  failActions,
  isServerAction,
  longDay,
  memberRowButton,
  openRemoveMember,
  monthHeading,
  openDialog,
  openEditExpense,
  openExpenseDetail,
  shortDayText,
  openTab,
  pickDate,
  toast,
  CONNECTION_FAILED,
  utcDay,
  waitForHydration,
} from "./helpers";

// Browser-only form behaviour that unit tests (first render only) can't see:
// Modal close/stay-open, drafts, double submits, keyboard, bigint amounts.
// Each test creates its own group, so they run in parallel.
//
// A parked gap is deliberately not encoded (docs/decisions.md): clicks before
// hydration (openDialog retries; waitForHydration).
test.describe.configure({ mode: "parallel" });

async function createGroup(page: Page, name: string, currency = "USD") {
  await page.goto("/groups/new");
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: currency }).check();
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
}

async function members(page: Page) {
  return openTab(page, "Members");
}

async function expenses(page: Page) {
  return openTab(page, "Expenses");
}

async function openAddMember(page: Page) {
  return openDialog(
    page,
    (await members(page)).getByRole("button", { name: "Add member" }),
    "Add member",
  );
}

async function openAddExpense(page: Page) {
  return openDialog(page, addExpenseOpener(page), "Add expense");
}

async function addMember(page: Page, name: string) {
  const dialog = await openAddMember(page);
  await dialog.getByLabel("Member name").fill(name);
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    (await members(page)).getByText(name, { exact: true }),
  ).toBeVisible();
}

/** An expense shared by one member only: that member owes the whole amount. */
async function addExpenseFor(
  page: Page,
  members: readonly string[],
  amount: string,
  payer: string,
  sharer: string,
) {
  const dialog = await openAddExpense(page);
  await dialog.getByLabel("Amount (USD)").fill(amount);
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: payer, exact: true })
    .check();
  const sharedBy = dialog.getByRole("group", { name: "Shared by" });
  for (const name of members) {
    await sharedBy
      .getByRole("checkbox", { name, exact: true })
      .setChecked(name === sharer);
  }
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
}

test("member Modals: a remove closes on success; a duplicate name and an in-use member keep the dialog open", async ({
  page,
}) => {
  await createGroup(page, "E2E member errors");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  // Aung pays an expense shared by Aung only, so Bo Bo has none.
  const expenseDialog = await openAddExpense(page);
  await expenseDialog.getByLabel("Amount (USD)").fill("10");
  await expenseDialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await expenseDialog
    .getByRole("group", { name: "Shared by" })
    .getByRole("checkbox", { name: "Bo Bo" })
    .uncheck();
  await expenseDialog.getByRole("button", { name: "Add expense" }).click();
  await expect(expenseDialog).toBeHidden();

  // Duplicate name (CONFLICT): stays open, alert, typed name kept.
  const addDialog = await openAddMember(page);
  await addDialog.getByLabel("Member name").fill("aung");
  await addDialog.getByRole("button", { name: "Add member" }).click();
  await expect(addDialog.getByRole("alert")).toHaveText(
    "Error: A member named “aung” is already in this group.",
  );
  await expect(addDialog).toBeVisible();
  await expect(addDialog.getByLabel("Member name")).toHaveValue("aung");
  await expect((await members(page)).getByRole("listitem")).toHaveCount(2);
  // Close + reopen: the old alert is gone, the typed name is kept.
  await addDialog.getByRole("button", { name: "Close" }).click();
  await expect(addDialog).toBeHidden();
  await openAddMember(page);
  await expect(addDialog.getByRole("alert")).toHaveCount(0);
  await expect(addDialog.getByLabel("Member name")).toHaveValue("aung");
  // A new submit is a new error: the alert is back.
  await addDialog.getByRole("button", { name: "Add member" }).click();
  await expect(addDialog.getByRole("alert")).toHaveText(
    "Error: A member named “aung” is already in this group.",
  );
  await addDialog.getByRole("button", { name: "Close" }).click();

  // Remove a member who pays for an expense (CONFLICT): stays open.
  const removeAung = await openRemoveMember(page, await members(page), "Aung");
  for (const name of ["Back", "Remove member"]) {
    await expect(
      removeAung.getByRole("button", { name }).locator("svg"),
    ).toHaveCount(1);
  }
  await removeAung.getByRole("button", { name: "Remove member" }).click();
  await expect(removeAung.getByRole("alert")).toHaveText(
    "Error: This member paid for or shares an expense and can't be removed.",
  );
  await expect(removeAung).toBeVisible();
  await expect(
    (await members(page)).getByText("Aung", { exact: true }),
  ).toBeVisible();
  // Close + reopen: the old alert is gone.
  await removeAung.getByRole("button", { name: "Close" }).click();
  await expect(removeAung).toBeHidden();
  await openRemoveMember(page, await members(page), "Aung");
  await expect(removeAung.getByRole("alert")).toHaveCount(0);
  // A new submit is a new error: the alert is back.
  await removeAung.getByRole("button", { name: "Remove member" }).click();
  await expect(removeAung.getByRole("alert")).toHaveText(
    "Error: This member paid for or shares an expense and can't be removed.",
  );
  await removeAung.getByRole("button", { name: "Close" }).click();

  // Remove a member with no expenses: the dialog closes and the row goes.
  const removeBoBo = await openRemoveMember(page, await members(page), "Bo Bo");
  await removeBoBo.getByRole("button", { name: "Remove member" }).click();
  await expect(
    page.getByRole("dialog", { name: "Remove member?" }),
  ).toHaveCount(0);
  await expect(
    (await members(page)).getByText("Bo Bo", { exact: true }),
  ).toHaveCount(0);
  await expect((await members(page)).getByRole("listitem")).toHaveCount(1);
});

test("Add expense keeps a draft across Close and Esc and is empty after a success", async ({
  page,
}) => {
  await createGroup(page, "E2E draft");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");

  const dialog = await openAddExpense(page);
  const amount = dialog.getByLabel("Amount (USD)");
  const description = dialog.getByLabel("Description (optional)");
  const paidBy = dialog.getByRole("radiogroup", { name: "Paid by" });
  const sharedBy = dialog.getByRole("group", { name: "Shared by" });
  const expectDraft = async () => {
    await expect(amount).toHaveValue("12.34");
    await expect(description).toHaveValue("Taxi");
    await expect(paidBy.getByRole("radio", { name: "Bo Bo" })).toBeChecked();
    await expect(paidBy.getByRole("radio", { name: "Aung" })).not.toBeChecked();
    await expect(
      sharedBy.getByRole("checkbox", { name: "Aung" }),
    ).not.toBeChecked();
    await expect(
      sharedBy.getByRole("checkbox", { name: "Bo Bo" }),
    ).toBeChecked();
  };

  // No submit before the draft, so no error alert can be involved.
  await amount.fill("12.34");
  await description.fill("Taxi");
  await paidBy.getByRole("radio", { name: "Bo Bo" }).check();
  await sharedBy.getByRole("checkbox", { name: "Aung" }).uncheck();

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await openAddExpense(page);
  await expectDraft();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await openAddExpense(page);
  await expectDraft();

  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await expect(expenseRowButton(await expenses(page), "Taxi")).toContainText(
    "12.34 USD",
  );

  // After a success: empty fields, no payer, everyone shares again.
  await openAddExpense(page);
  await expect(amount).toHaveValue("");
  await expect(description).toHaveValue("");
  for (const radio of await paidBy.getByRole("radio").all()) {
    await expect(radio).not.toBeChecked();
  }
  await expect(sharedBy.getByRole("checkbox")).toHaveCount(2);
  for (const checkbox of await sharedBy.getByRole("checkbox").all()) {
    await expect(checkbox).toBeChecked();
  }
});

test("keyboard: focus starts on the title, Tab never reaches the page behind, Esc closes, Enter submits", async ({
  page,
}) => {
  // One member, so the page behind has its own focusable buttons
  // (Add expense, Add member, the Aung row) that Tab must not reach.
  await createGroup(page, "E2E keyboard");
  await addMember(page, "Aung");

  const dialog = await openAddMember(page);
  // Not on the ✕: it would open looking chosen, and Enter would close it.
  await expect(
    dialog.getByRole("heading", { name: "Add member" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();

  // Measured in Chromium (probe): Close -> Add member -> <body> (focus in
  // the browser UI) -> Member name -> Close ... Allowed: an element inside
  // the dialog, or <body>. Anything else is a page element behind the Modal.
  const focusState = () =>
    page.evaluate(() => {
      const active = document.activeElement;
      if (active === document.body) return "body";
      if (active && document.querySelector("dialog[open]")?.contains(active)) {
        return "dialog";
      }
      return `outside: ${active?.outerHTML.slice(0, 80) ?? "null"}`;
    });
  // 3 focusables in the dialog + body + 1 = a full cycle and a wrap.
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press(key);
      expect(await focusState(), `${key} #${i + 1}`).toMatch(/^(dialog|body)$/);
    }
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await openAddMember(page);
  await dialog.getByLabel("Member name").fill("Bo Bo");
  await dialog.getByLabel("Member name").press("Enter");
  await expect(dialog).toBeHidden();
  await expect(
    (await members(page)).getByText("Bo Bo", { exact: true }),
  ).toBeVisible();
});

test("a double-click on a submit button sends one action", async ({ page }) => {
  const actions = countServerActions(page);
  /** Runs `step`, then expects exactly one more Server Action than before. */
  const once = async (step: () => Promise<void>) => {
    const before = actions.count;
    await step();
    // A second request (queued or not) is sent before the first one's result
    // shows, so it would already be counted here.
    expect(actions.count).toBe(before + 1);
  };

  // Create group: waits for hydration, because a click before it is a native
  // form POST (parked gap). Note: the probe showed this step also sends one
  // action without disabled={pending}, so it is a regression check only.
  await page.goto("/groups/new");
  const create = page.getByRole("button", { name: "Create group" });
  await waitForHydration(create);
  await page.getByLabel("Group name").fill("E2E double click");
  await page.getByRole("radio", { name: "USD" }).check();
  await once(async () => {
    await create.dblclick();
    await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "E2E double click" }),
    ).toBeVisible();
  });

  // Add member: a second add would come back as CONFLICT and reopen the
  // dialog with an alert, so the request count is the precise check.
  for (const name of ["Aung", "Bo Bo"]) {
    const dialog = await openAddMember(page);
    await dialog.getByLabel("Member name").fill(name);
    await once(async () => {
      await dialog.getByRole("button", { name: "Add member" }).dblclick();
      await expect(dialog).toBeHidden();
      await expect(
        (await members(page)).getByText(name, { exact: true }),
      ).toBeVisible();
    });
  }

  // Add expense: 10.00 USD paid by Aung, shared by both (the default).
  const expenseDialog = await openAddExpense(page);
  await expenseDialog.getByLabel("Amount (USD)").fill("10");
  await expenseDialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await once(async () => {
    await expenseDialog.getByRole("button", { name: "Add expense" }).dblclick();
    await expect(expenseDialog).toBeHidden();
    await expect(
      expenseRowButton(await expenses(page), "No description"),
    ).toContainText("10.00 USD");
  });

  // splitEqually(1000, 2): q = 500, r = 0, so both shares are 5.00 USD in any
  // id order. Nets: Aung +5.00, Bo Bo -5.00 -> one line. A second settlement
  // would flip it to "Aung pays Bo Bo 5.00 USD".
  const balance = page.getByRole("region", { name: "Who pays whom" });
  const settleDialog = await openDialog(
    page,
    balance.getByRole("button", {
      name: "Mark as paid Bo Bo pays Aung 5.00 USD",
      exact: true,
    }),
    "Mark as paid?",
  );
  await once(async () => {
    await settleDialog
      .getByRole("button", { name: "Mark as paid", exact: true })
      .dblclick();
    await expect(balance.getByText("Everyone is settled up")).toBeVisible();
  });

  // Five submits, five actions. Counted before the reload: a page load also
  // sends one read-only action (RefreshGroupDates asks for the groups' dates).
  expect(actions.count).toBe(5);

  // Read back from the DB: one expense, two members, still settled.
  await page.reload();
  await expect((await expenses(page)).getByRole("listitem")).toHaveCount(1); // one expense
  await expect((await members(page)).getByRole("listitem")).toHaveCount(2);
  await expect(balance.getByText("Everyone is settled up")).toBeVisible();
});

test("an expense at the amount cap shows exact amounts and its line can be marked as paid", async ({
  page,
}) => {
  await createGroup(page, "E2E amount cap", "MMK");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");

  // Over the cap (amountMaxMinorUnits("MMK") + 1 = 10,000,000,000; MMK is
  // whole units): server error, the dialog stays open and every value is kept.
  const dialog = await openAddExpense(page);
  const amount = dialog.getByLabel("Amount (MMK)");
  const paidBy = dialog.getByRole("radiogroup", { name: "Paid by" });
  const sharedBy = dialog.getByRole("group", { name: "Shared by" });
  await amount.fill("10,000,000,000");
  await dialog.getByLabel("Description (optional)").fill("Cap");
  // Not today's date: after the error it must not jump back to the default.
  await pickDate(dialog, utcDay(-3));
  await paidBy.getByRole("radio", { name: "Aung" }).check();
  await sharedBy.getByRole("checkbox", { name: "Aung" }).uncheck();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(amount).toHaveAccessibleDescription(
    /Error: Amount must be at most 9,999,999,999$/,
  );
  await expect(dialog).toBeVisible();
  const expectOverCapValues = async () => {
    await expect(amount).toHaveValue("10,000,000,000");
    await expect(dialog.getByLabel("Description (optional)")).toHaveValue(
      "Cap",
    );
    await expect(dateField(dialog)).toHaveAccessibleName(
      `Date ${dayText(utcDay(-3))}`,
    );
    await expect(paidBy.getByRole("radio", { name: "Aung" })).toBeChecked();
    await expect(
      sharedBy.getByRole("checkbox", { name: "Aung" }),
    ).not.toBeChecked();
    await expect(
      sharedBy.getByRole("checkbox", { name: "Bo Bo" }),
    ).toBeChecked();
  };
  await expectOverCapValues();

  // Close + reopen: the old field error is gone, the values are kept.
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await openAddExpense(page);
  await expect(dialog.getByText(/^Error:/)).toHaveCount(0);
  await expect(amount).not.toHaveAccessibleDescription(/Error:/);
  await expectOverCapValues();
  // A new submit is a new error: the field error is back.
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(amount).toHaveAccessibleDescription(
    /Error: Amount must be at most 9,999,999,999$/,
  );
  await expectOverCapValues();

  // Exactly the cap: amountMaxMinorUnits("MMK") = 9_999_999_999n
  // = 9,999,999,999 MMK, paid by Aung, shared by Bo Bo only.
  await amount.fill("9,999,999,999");
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await expect(expenseRowButton(await expenses(page), "Cap")).toContainText(
    "9,999,999,999 MMK",
  );

  // splitEqually(9_999_999_999n, [Bo Bo]): n = 1, q = 9,999,999,999,
  // r = 0, so Bo Bo's share is the whole amount (no id-order dependence).
  // Nets: Aung +9,999,999,999 (paid, shares nothing), Bo Bo the negative.
  // computeTransfers: one line, Bo Bo -> Aung 9,999,999,999.
  // This line appeared through refresh(), so SettleForm was rendered in the
  // browser from the RSC payload (bigint "$n…"), not hydrated from SSR HTML.
  const balance = page.getByRole("region", { name: "Who pays whom" });
  const lines = balance.getByRole("list", { name: "Who pays whom" });
  const perMember = async () =>
    (await openTab(page, "Members")).getByRole("list");
  const memberRow = async (name: string) =>
    (await perMember())
      .getByRole("listitem")
      .filter({ has: page.getByText(name, { exact: true }) });
  await expect(lines.getByRole("listitem")).toHaveCount(1);
  await expect(
    debtLine(lines, "Bo Bo pays Aung 9,999,999,999 MMK"),
  ).toBeVisible();
  await expect(await memberRow("Aung")).toContainText(
    "gets back 9,999,999,999 MMK",
  );
  await expect(await memberRow("Bo Bo")).toContainText(
    "owes 9,999,999,999 MMK",
  );

  // Mark as paid: the hidden amount ("9999999999") must parse back to
  // exactly the cap (the settle schema allows <= amountMaxMinorUnits("MMK")).
  const settleDialog = await openDialog(
    page,
    lines.getByRole("button", {
      name: "Mark as paid Bo Bo pays Aung 9,999,999,999 MMK",
      exact: true,
    }),
    "Mark as paid?",
  );
  await settleDialog
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "Mark as paid?" })).toHaveCount(
    0,
  );
  const settled = async () => {
    await expect(balance.getByText("Everyone is settled up")).toBeVisible();
    await expect(await memberRow("Aung")).toContainText("settled up");
    await expect(await memberRow("Bo Bo")).toContainText("settled up");
    await expect(expenseRowButton(await expenses(page), "Cap")).toContainText(
      "9,999,999,999 MMK",
    );
  };
  await settled();

  // Server-rendered from the DB (the SSR path).
  await page.reload();
  await settled();
});

test("Mark as paid closes its dialog when the recomputed balance has the same line again", async ({
  page,
}) => {
  await createGroup(page, "E2E same line");
  const names = ["Aung", "Bo Bo", "Chit", "Daw Mya", "Ei Ei"];
  for (const name of names) await addMember(page, name);

  // Each expense is shared by one member, so splitEqually gives that member
  // the whole amount (n = 1, r = 0): no remainder, no id-order dependence.
  const addExpense = (amount: string, payer: string, sharer: string) =>
    addExpenseFor(page, names, amount, payer, sharer);
  await addExpense("8", "Ei Ei", "Aung");
  await addExpense("2", "Chit", "Aung");
  await addExpense("6", "Daw Mya", "Bo Bo");
  await addExpense("3", "Chit", "Bo Bo");

  const balance = page.getByRole("region", { name: "Who pays whom" });
  const lines = balance.getByRole("list", { name: "Who pays whom" });
  const perMember = async () =>
    (await openTab(page, "Members")).getByRole("list");
  const expectLines = async (expected: string[]) => {
    await expect(lines.getByRole("listitem")).toHaveCount(expected.length);
    await expect(lines.getByRole("listitem")).toContainText(expected);
  };
  const expectNets = async (expected: Record<string, string>) => {
    for (const [name, status] of Object.entries(expected)) {
      await expect(
        (await perMember())
          .getByRole("listitem")
          .filter({ has: page.getByText(name, { exact: true }) }),
      ).toContainText(status);
    }
  };

  // Nets: Aung -10, Bo Bo -9, Chit +5, Daw Mya +6, Ei Ei +8. computeTransfers,
  // with a unique largest debtor and creditor at every step (so the result
  // does not depend on the random ids):
  // Aung->Ei Ei 8 (Aung -2), Bo Bo->Daw Mya 6 (Bo Bo -3), Bo Bo->Chit 3
  // (Chit +2), Aung->Chit 2.
  await expectNets({
    Aung: "owes 10.00 USD",
    "Bo Bo": "owes 9.00 USD",
    Chit: "gets back 5.00 USD",
    "Daw Mya": "gets back 6.00 USD",
    "Ei Ei": "gets back 8.00 USD",
  });
  await expectLines([
    "Aung pays Ei Ei 8.00 USD",
    "Bo Bo pays Daw Mya 6.00 USD",
    "Bo Bo pays Chit 3.00 USD",
    "Aung pays Chit 2.00 USD",
  ]);

  const settleDialog = await openDialog(
    page,
    lines.getByRole("button", {
      name: "Mark as paid Aung pays Chit 2.00 USD",
      exact: true,
    }),
    "Mark as paid?",
  );
  await settleDialog
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();

  // Settling Aung->Chit 2: Aung -8, Bo Bo -9, Chit +3, Daw Mya +6, Ei Ei +8.
  // Greedy (again no ties): Bo Bo->Ei Ei 8 (Bo Bo -1), Aung->Daw Mya 6
  // (Aung -2), Aung->Chit 2 (Chit +1), Bo Bo->Chit 1. "Aung pays Chit
  // 2.00 USD" is back with the same key, so React keeps its SettleForm.
  const after = async () => {
    await expectLines([
      "Bo Bo pays Ei Ei 8.00 USD",
      "Aung pays Daw Mya 6.00 USD",
      "Aung pays Chit 2.00 USD",
      "Bo Bo pays Chit 1.00 USD",
    ]);
    // Exactly one settlement: two would give Aung -6.00 and Chit +1.00.
    await expectNets({
      Aung: "owes 8.00 USD",
      "Bo Bo": "owes 9.00 USD",
      Chit: "gets back 3.00 USD",
      "Daw Mya": "gets back 6.00 USD",
      "Ei Ei": "gets back 8.00 USD",
    });
  };
  await after();
  // The refresh has arrived (lines above); the dialog must be closed.
  await expect(page.getByRole("dialog", { name: "Mark as paid?" })).toHaveCount(
    0,
  );

  // Server-rendered from the DB (the SSR path).
  await page.reload();
  await after();
});

test("Mark as paid again on a line that came back is a new payment, not a repeat", async ({
  page,
}) => {
  await createGroup(page, "E2E same line twice");
  const names = ["Aung", "Bo Bo", "Chit", "Daw Mya", "Ei Ei"];
  for (const name of names) await addMember(page, name);
  // The nets of the test above: Aung pays Chit 2.00 comes back once, with the
  // same key, so React keeps its SettleForm. Its hidden lastPaymentId must
  // follow the refreshed page, or the second real payment would be refused.
  await addExpenseFor(page, names, "8", "Ei Ei", "Aung");
  await addExpenseFor(page, names, "2", "Chit", "Aung");
  await addExpenseFor(page, names, "6", "Daw Mya", "Bo Bo");
  await addExpenseFor(page, names, "3", "Chit", "Bo Bo");

  const line = page
    .getByRole("region", { name: "Who pays whom" })
    .getByRole("button", {
      name: "Mark as paid Aung pays Chit 2.00 USD",
      exact: true,
    });
  const payments = await openTab(page, "Payments");
  for (const count of [1, 2]) {
    const dialog = await openDialog(page, line, "Mark as paid?");
    await dialog
      .getByRole("button", { name: "Mark as paid", exact: true })
      .click();
    await expect(dialog).toBeHidden();
    await expect(payments.getByRole("listitem")).toHaveCount(count);
  }
});

test("the same line marked as paid on two devices is recorded once", async ({
  page,
  browser,
}) => {
  await createGroup(page, "E2E two devices");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  await addExpenseFor(page, ["Aung", "Bo Bo"], "5", "Aung", "Bo Bo");

  // Bo Bo's 5.00 share (n = 1, r = 0): one line, Bo Bo pays Aung 5.00.
  const other = await browser.newContext();
  try {
    const stale = await other.newPage();
    await stale.goto(page.url());
    const open = (on: Page) =>
      openDialog(
        on,
        on.getByRole("button", {
          name: "Mark as paid Bo Bo pays Aung 5.00 USD",
          exact: true,
        }),
        "Mark as paid?",
      );
    const staleDialog = await open(stale); // loaded before the first payment

    const dialog = await open(page);
    await dialog
      .getByRole("button", { name: "Mark as paid", exact: true })
      .click();
    await expect(page.getByText("Everyone is settled up")).toBeVisible();

    await staleDialog
      .getByRole("button", { name: "Mark as paid", exact: true })
      .click();
    await expect(toast(stale)).toContainText("Not saved");
    await expect(
      toast(stale).getByRole("button", { name: "Undo" }),
    ).toHaveCount(0);
    await expect(staleDialog).toBeHidden();
    // Unlike a save's toast it stays when a dialog opens: nothing else says it.
    const edit = await openDialog(
      stale,
      stale.getByRole("button", { name: "Edit group" }),
      "Edit group",
    );
    await expect(edit.getByText("Not saved")).toBeVisible({ timeout: 1_000 });
    await edit.getByRole("button", { name: "Close" }).click();
    // Refreshed: settled, not flipped to "Aung pays Bo Bo 5.00 USD".
    await expect(stale.getByText("Everyone is settled up")).toBeVisible();

    await stale.reload();
    await expect(
      (await openTab(stale, "Payments")).getByRole("listitem"),
    ).toHaveCount(1);
  } finally {
    await other.close();
  }
});

test("Mark as paid: a rejected settlement keeps the dialog open with the alert", async ({
  page,
}) => {
  await createGroup(page, "E2E settle error");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  const expenseDialog = await openAddExpense(page);
  await expenseDialog.getByLabel("Amount (USD)").fill("10");
  await expenseDialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await expenseDialog.getByRole("button", { name: "Add expense" }).click();
  await expect(expenseDialog).toBeHidden();

  // splitEqually(1000, 2): q = 500, r = 0, so both shares are 5.00 USD in any
  // id order. Nets: Aung +5.00, Bo Bo -5.00 -> one line.
  const balance = page.getByRole("region", { name: "Who pays whom" });
  const lines = balance.getByRole("list", { name: "Who pays whom" });
  const perMember = async () =>
    (await openTab(page, "Members")).getByRole("list");
  const memberRow = async (name: string) =>
    (await perMember())
      .getByRole("listitem")
      .filter({ has: page.getByText(name, { exact: true }) });
  const unchanged = async () => {
    await expect(lines.getByRole("listitem")).toHaveCount(1);
    await expect(debtLine(lines, "Bo Bo pays Aung 5.00 USD")).toBeVisible();
    await expect(await memberRow("Aung")).toContainText("gets back 5.00 USD");
    await expect(await memberRow("Bo Bo")).toContainText("owes 5.00 USD");
  };
  await unchanged();

  const dialog = await openDialog(
    page,
    lines.getByRole("button", {
      name: "Mark as paid Bo Bo pays Aung 5.00 USD",
      exact: true,
    }),
    "Mark as paid?",
  );
  // The only settle error user input reaches needs a line above the amount
  // cap (docs/decisions.md, Known limitations (settle)), so force a server
  // rejection instead. A hidden input has no role, label or text, hence the
  // name selector. A probe showed the DOM edit reaches the
  // submitted FormData (the action reads FormData, not the previous state).
  await dialog
    .locator('input[name="amount"]')
    .evaluate((input: HTMLInputElement) => {
      input.value = "0";
    });

  const actions = countServerActions(page);
  await dialog
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  const alert = dialog.getByRole("alert");
  await expect(alert).toHaveText(/^Error:/);
  await expect(alert).toContainText("Amount must be more than 0");
  await expect(dialog).toBeVisible();
  expect(actions.count).toBe(1);
  await unchanged();

  // Close with Esc (the dialog's native close event) + reopen: the old alert
  // is gone.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await openDialog(
    page,
    lines.getByRole("button", {
      name: "Mark as paid Bo Bo pays Aung 5.00 USD",
      exact: true,
    }),
    "Mark as paid?",
  );
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  // A new submit is a new error: the alert is back. The amount is forced to
  // 0 again, so the result doesn't depend on whether the form reset after
  // the first error restored the hidden value.
  await dialog
    .locator('input[name="amount"]')
    .evaluate((input: HTMLInputElement) => {
      input.value = "0";
    });
  await dialog
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect(alert).toContainText("Amount must be more than 0");
  expect(actions.count).toBe(2);
  await unchanged();

  // Server-rendered from the DB: no settlement was recorded.
  await page.reload();
  await unchanged();
});

async function addExpense(
  page: Page,
  amount: string,
  description: string,
  payer: string,
) {
  const dialog = await openAddExpense(page);
  await dialog.getByLabel("Amount (USD)").fill(amount);
  await dialog.getByLabel("Description (optional)").fill(description);
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: payer })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
}

/** An Expenses list row: its button (description, payer, split, amount). */
async function expenseRow(page: Page, description: string) {
  return expenseRowButton(await expenses(page), description);
}

test("Edit expense: a save closes the dialog and updates row, balance and activity; an invalid amount keeps it open", async ({
  page,
}) => {
  await createGroup(page, "E2E edit expense");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  await addExpense(page, "10", "Taxi", "Aung");

  const dialog = await openEditExpense(page, await expenses(page), "Taxi");
  const amount = dialog.getByLabel("Amount (USD)");
  // Starts from the saved expense (plain decimal, payer, both sharing).
  await expect(amount).toHaveValue("10.00");
  await expect(dialog.getByLabel("Description (optional)")).toHaveValue("Taxi");
  await expect(
    dialog
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Aung" }),
  ).toBeChecked();

  // Error: stays open with the field error; nothing saved.
  await amount.fill("0");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Amount must be more than 0")).toBeVisible();
  await expect(dialog).toBeVisible();
  // The failed save keeps what was typed (React resets fields after an action).
  await expect(amount).toHaveValue("0");
  await expect(await expenseRow(page, "Taxi")).toContainText("10.00 USD");

  // Close discards an edit that was typed but never submitted.
  await amount.fill("99");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await openEditExpense(page, await expenses(page), "Taxi");
  await expect(amount).toHaveValue("10.00");

  // Success: closes, row and balance show the new amount.
  await amount.fill("30");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(await expenseRow(page, "Taxi")).toContainText("30.00 USD");
  // splitEqually(3000, 2): q = 1500, r = 0, so both shares are 15.00 USD.
  await expect(
    debtLine(
      page.getByRole("region", { name: "Who pays whom" }),
      "Bo Bo pays Aung 15.00 USD",
    ),
  ).toBeVisible();
  await expect(
    (await openTab(page, "Activity")).getByRole("listitem").first(),
  ).toContainText(
    "Edited expense “Taxi”: 10.00 USD → 30.00 USD — paid by Aung, shared by 2",
  );
});

test("Split by exact amounts with notes, then shares: a wrong sum keeps the dialog open with the typed rows; saves close it and update row and balance", async ({
  page,
}) => {
  await createGroup(page, "E2E split", "MMK");
  for (const name of ["Aung", "Bo Bo", "Chit"]) await addMember(page, name);

  const dialog = await openAddExpense(page);
  await dialog.getByLabel("Amount (MMK)").fill("1,000");
  await dialog.getByLabel("Description (optional)").fill("Hotel");
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();

  // CSS only: the checked Split radio shows its section and hides the others.
  const split = dialog.getByRole("radiogroup", { name: "Split" });
  const sharedBy = dialog.getByRole("group", { name: "Shared by" });
  const exact = dialog.getByRole("group", { name: "Exact amounts" });
  const shares = dialog.getByRole("group", { name: "Shares" });
  await expect(split.getByRole("radio", { name: "Equally" })).toBeChecked();
  await expect(sharedBy).toBeVisible();
  await expect(exact).toBeHidden();
  await expect(shares).toBeHidden();
  await split.getByRole("radio", { name: "Exact amounts" }).check();
  await expect(exact).toBeVisible();
  await expect(sharedBy).toBeHidden();
  await expect(shares).toBeHidden();

  // Errors: Chit has a note but no amount (on Chit's amount, so the sum
  // is not checked yet). Stays open; the mode, rows and notes are kept.
  const note = (scope: Locator, name: string) =>
    scope.getByLabel(`What ${name} had (optional)`);
  await exact.getByLabel("Aung", { exact: true }).fill("600");
  await note(exact, "Aung").fill("Latte");
  await exact.getByLabel("Bo Bo", { exact: true }).fill("300");
  await note(exact, "Chit").fill("Tea");
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(
    exact.getByLabel("Chit", { exact: true }),
  ).toHaveAccessibleDescription("Error: Enter an amount, or clear the note");
  await expect(note(exact, "Aung")).toHaveValue("Latte");
  await expect(note(exact, "Chit")).toHaveValue("Tea");

  // Error: 600 + 300 is not 1,000. Stays open; the mode and rows are kept.
  await note(exact, "Chit").fill("");
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(
    exact.getByText("The amounts add up to 900 MMK, not 1,000 MMK"),
  ).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(
    split.getByRole("radio", { name: "Exact amounts" }),
  ).toBeChecked();
  await expect(exact.getByLabel("Aung", { exact: true })).toHaveValue("600");
  await expect(exact.getByLabel("Bo Bo", { exact: true })).toHaveValue("300");
  await expect(exact.getByLabel("Chit", { exact: true })).toHaveValue("");

  // Success: closes; the row shows each part, with Aung's note.
  await exact.getByLabel("Bo Bo", { exact: true }).fill("400");
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  // The row is short; the detail view lists each part with Aung's note.
  await expect(await expenseRow(page, "Hotel")).toContainText(
    "Paid by Aung · split by amount",
  );
  const hotel = await openExpenseDetail(page, await expenses(page), "Hotel");
  await expect(hotel.getByRole("listitem")).toHaveText([
    /^AUAung\s*Latte\s*600 MMK\s*gets back 400 MMK$/,
    /^BBBo Bo\s*400 MMK\s*owes Aung$/,
  ]);
  await hotel.getByRole("button", { name: "Close" }).click();
  await expect(hotel).toBeHidden();
  // splitExact: Aung owes 600 of the 1,000 they paid, Bo Bo 400. Aung +400.
  const balance = page.getByRole("region", { name: "Who pays whom" });
  await expect(debtLine(balance, "Bo Bo pays Aung 400 MMK")).toBeVisible();

  // Edit to shares 1 : 1 : 2. splitByShares(1,000): S = 4, so 250, 250 and
  // 500 with no remainder (the ids are random, so a remainder's owner is not
  // known here). Aung +750; Bo Bo -250; Chit -500.
  const editDialog = await openEditExpense(page, await expenses(page), "Hotel");
  const editSplit = editDialog.getByRole("radiogroup", { name: "Split" });
  const editExact = editDialog.getByRole("group", { name: "Exact amounts" });
  const editShares = editDialog.getByRole("group", { name: "Shares" });
  // Starts from the saved split.
  await expect(
    editSplit.getByRole("radio", { name: "Exact amounts" }),
  ).toBeChecked();
  await expect(editExact.getByLabel("Aung", { exact: true })).toHaveValue(
    "600",
  );
  await expect(note(editExact, "Aung")).toHaveValue("Latte");
  await editSplit.getByRole("radio", { name: "Shares" }).check();
  await expect(editShares).toBeVisible();
  await expect(editExact).toBeHidden();
  await editShares.getByLabel("Aung", { exact: true }).fill("1");
  await editShares.getByLabel("Bo Bo", { exact: true }).fill("1");
  await editShares.getByLabel("Chit", { exact: true }).fill("2");
  await editDialog.getByRole("button", { name: "Save" }).click();
  await expect(editDialog).toBeHidden();
  await expect(await expenseRow(page, "Hotel")).toContainText(
    "Paid by Aung · split by shares",
  );
  const hotelShares = await openExpenseDetail(
    page,
    await expenses(page),
    "Hotel",
  );
  await expect(hotelShares.getByRole("listitem")).toHaveText([
    /^AUAung\s*1 share\s*250 MMK\s*gets back 750 MMK$/,
    /^BBBo Bo\s*1 share\s*250 MMK\s*owes Aung$/,
    /^CHChit\s*2 shares\s*500 MMK\s*owes Aung$/,
  ]);
  await hotelShares.getByRole("button", { name: "Close" }).click();
  await expect(debtLine(balance, "Chit pays Aung 500 MMK")).toBeVisible();
  await expect(debtLine(balance, "Bo Bo pays Aung 250 MMK")).toBeVisible();
});

test("Delete expense: a rejected delete keeps the confirmation open; a delete closes it, removes only that row, and the other row keeps its own form", async ({
  page,
}) => {
  await createGroup(page, "E2E delete expense");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  await addExpense(page, "10", "Taxi", "Aung");
  // Leave Taxi's form (then the only row) with a failed save and its draft.
  const editTaxiFirst = await openEditExpense(
    page,
    await expenses(page),
    "Taxi",
  );
  await editTaxiFirst.getByLabel("Amount (USD)").fill("0");
  await editTaxiFirst.getByRole("button", { name: "Save" }).click();
  await expect(
    editTaxiFirst.getByText("Amount must be more than 0"),
  ).toBeVisible();
  await editTaxiFirst.getByRole("button", { name: "Close" }).click();
  await expect(editTaxiFirst).toBeHidden();

  await addExpense(page, "20", "Lunch", "Bo Bo"); // newest: the first row

  const editLunch = await openEditExpense(page, await expenses(page), "Lunch");
  // Lunch was added after Taxi and took the first row: its form must show
  // Lunch, not the state of the form that row had before.
  await expect(editLunch.getByLabel("Amount (USD)")).toHaveValue("20.00");
  await expect(editLunch.getByLabel("Description (optional)")).toHaveValue(
    "Lunch",
  );
  // By keyboard: switching views keeps focus on the first footer button
  // (Delete… <-> Back), so it never drops to the page.
  await editLunch.getByRole("button", { name: "Delete…" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page
      .getByRole("dialog", { name: "Delete expense?" })
      .getByRole("button", { name: "Back" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    editLunch.getByRole("button", { name: "Delete…" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  const confirm = page.getByRole("dialog", { name: "Delete expense?" });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText(
    "“Lunch” 20.00 USD will be removed from this group and the balance. You can restore it for 7 days.",
  );

  // A delete error needs a server rejection: a stale page whose expense is
  // already gone. Simulate it by pointing the hidden id at a missing expense
  // (a hidden input has no role, label or text, hence the name selector).
  const hiddenId = confirm.locator('input[name="expenseId"]');
  const realId = await hiddenId.inputValue();
  await hiddenId.evaluate((input: HTMLInputElement) => {
    input.value = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
  });
  await confirm.getByRole("button", { name: "Delete expense" }).click();
  const alert = confirm.getByRole("alert");
  await expect(alert).toHaveText("Error: Expense not found");
  await expect(confirm).toBeVisible();
  await expect(await expenseRow(page, "Lunch")).toHaveCount(1);

  // Success: closes, and only Lunch is gone.
  await hiddenId.evaluate((input: HTMLInputElement, id: string) => {
    input.value = id;
  }, realId);
  await confirm.getByRole("button", { name: "Delete expense" }).click();
  await expect(confirm).toBeHidden();
  await expect(await expenseRow(page, "Lunch")).toHaveCount(0);
  await expect(await expenseRow(page, "Taxi")).toContainText("10.00 USD");
  await expect(
    (await openTab(page, "Activity")).getByRole("listitem").first(),
  ).toContainText(
    "Deleted expense “Lunch” 20.00 USD — paid by Bo Bo, shared by 2",
  );

  // Taxi, now the first row, opens with its saved values: Close discarded
  // the failed draft ("0"), and Lunch's deleted form is not reused.
  const editTaxi = await openEditExpense(page, await expenses(page), "Taxi");
  await expect(editTaxi.getByLabel("Amount (USD)")).toHaveValue("10.00");
  await expect(editTaxi.getByLabel("Description (optional)")).toHaveValue(
    "Taxi",
  );
});

test("Expense detail: a row opens who owes what; Delete… comes Back to it, Edit opens the form, and each open starts on the detail", async ({
  page,
}) => {
  await createGroup(page, "E2E expense detail");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  await addExpense(page, "10", "Taxi", "Aung");

  // The row is short: description, who paid and how it is split, the amount.
  await expect(await expenseRow(page, "Taxi")).toHaveText(
    /^TaxiPaid by Aung · split 2 ways\s*10\.00 USD$/,
  );
  const detail = await openExpenseDetail(page, await expenses(page), "Taxi");
  await expect(detail).toContainText("Paid by Aung");
  await expect(detail).toContainText("Split equally · 2 people");
  await expect(detail.getByRole("listitem")).toHaveText([
    /^AUAung\s*5\.00 USD\s*gets back 5\.00 USD$/,
    /^BBBo Bo\s*5\.00 USD\s*owes Aung$/,
  ]);

  // Delete… stands apart from Edit: at the footer's left end.
  const deleteBox = (await detail
    .getByRole("button", { name: "Delete…" })
    .boundingBox())!;
  const editBox = (await detail
    .getByRole("button", { name: "Edit" })
    .boundingBox())!;
  const dialogBox = (await detail.boundingBox())!;
  expect(deleteBox.x - dialogBox.x).toBeLessThan(40);
  expect(editBox.x - (deleteBox.x + deleteBox.width)).toBeGreaterThan(100);

  // Delete… from the detail: Back returns to the detail, not the edit form.
  await detail.getByRole("button", { name: "Delete…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete expense?" });
  await expect(confirm).toBeVisible();
  for (const name of ["Back", "Delete expense"]) {
    await expect(
      confirm.getByRole("button", { name }).locator("svg"),
    ).toHaveCount(1);
  }
  await confirm.getByRole("button", { name: "Back" }).click();
  await expect(detail).toBeVisible();
  await expect(detail.getByRole("button", { name: "Edit" })).toBeVisible();

  // Edit opens the form in the same dialog; Close, then a reopen starts on the detail.
  await detail.getByRole("button", { name: "Edit", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit expense" });
  await expect(edit.getByLabel("Amount (USD)")).toHaveValue("10.00");
  await edit.getByRole("button", { name: "Close" }).click();
  await expect(edit).toBeHidden();
  await openExpenseDetail(page, await expenses(page), "Taxi");
  await expect(detail.getByText("Who owes what")).toBeVisible();
});

test("Edit expense: an error that arrives late shows on its own view", async ({
  page,
}) => {
  await createGroup(page, "E2E late errors");
  await addMember(page, "Aung");
  await addExpense(page, "10", "Taxi", "Aung");
  const groupUrl = page.url();

  // Holds the next Server Action's POST until release() (a gate, no sleep).
  const holdAction = async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const held = { count: 0 };
    await page.route(groupUrl, async (route) => {
      if (isServerAction(route.request())) {
        held.count += 1;
        await gate;
      }
      await route.continue();
    });
    return { held, release };
  };

  const openEdit = async () =>
    openEditExpense(page, await expenses(page), "Taxi");

  // A delete that fails after Esc: the dialog reopens on the delete view.
  const dialog = await openEdit();
  await dialog.getByRole("button", { name: "Delete…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete expense?" });
  // A missing id, as a stale page would send (no role or label: by name).
  await confirm
    .locator('input[name="expenseId"]')
    .evaluate((input: HTMLInputElement) => {
      input.value = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
    });
  const deleteGate = await holdAction();
  await confirm.getByRole("button", { name: "Delete expense" }).click();
  await expect(
    confirm.getByRole("button", { name: "Deleting…" }),
  ).toBeDisabled();
  // Back would leave the view the error is about to land on. Soft: a run
  // without the fix also reaches the hidden-alert check below.
  await expect
    .soft(confirm.getByRole("button", { name: "Back" }))
    .toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  deleteGate.release();
  await expect(confirm.getByRole("alert")).toHaveText(
    "Error: Expense not found",
  );
  expect(deleteGate.held.count).toBe(1);
  await page.unroute(groupUrl);
  await confirm.getByRole("button", { name: "Close" }).click();
  await expect(confirm).toBeHidden();

  // A save that fails after "Delete…": the dialog goes back to the edit view.
  await openEdit();
  await dialog.getByLabel("Amount (USD)").fill("0");
  const saveGate = await holdAction();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Delete…" }).click();
  await expect(confirm).toBeVisible();
  saveGate.release();
  await expect(dialog.getByText("Amount must be more than 0")).toBeVisible();
  await expect(dialog.getByLabel("Amount (USD)")).toHaveValue("0");
  expect(saveGate.held.count).toBe(1);
  await page.unroute(groupUrl);
});

test("Edit expense starts from the latest saved expense, even after another tab changed it", async ({
  page,
  context,
}) => {
  await createGroup(page, "E2E edit two tabs");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  await addExpense(page, "10", "Taxi", "Aung");

  // A second tab on the same group, loaded while the expense is 10.00 USD.
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(await expenseRow(other, "Taxi")).toContainText("10.00 USD");

  // The first tab changes it to 30.00 USD.
  const dialog = await openEditExpense(page, await expenses(page), "Taxi");
  await dialog.getByLabel("Amount (USD)").fill("30");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // The second tab gets the new row through its own action's refresh().
  await addMember(other, "Chit");
  await expect(await expenseRow(other, "Taxi")).toContainText("30.00 USD");

  // Its Edit form must start from 30.00 USD: a form that kept 10.00 would
  // silently undo the first tab's change on the next save.
  const stale = await openEditExpense(other, await expenses(other), "Taxi");
  await expect(stale.getByLabel("Amount (USD)")).toHaveValue("30.00");
});

test("Undo payment: a rejected undo keeps the dialog open; an undo closes it, removes the payment and brings the line back", async ({
  page,
}) => {
  await createGroup(page, "E2E undo payment");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  await addExpense(page, "10", "Taxi", "Aung");

  // splitEqually(1000, 2): both shares 5.00 USD, so Bo Bo pays Aung 5.00.
  const lines = page
    .getByRole("region", { name: "Who pays whom" })
    .getByRole("list", { name: "Who pays whom" });
  const settle = await openDialog(
    page,
    lines.getByRole("button", {
      name: "Mark as paid Bo Bo pays Aung 5.00 USD",
      exact: true,
    }),
    "Mark as paid?",
  );
  await settle
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect(settle).toBeHidden();
  await expect(lines).toHaveCount(0);

  const payments = await openTab(page, "Payments");
  await expect(payments.getByRole("listitem")).toHaveCount(1);
  // Under a day heading with the browser's "Today", like the Expenses list.
  await expect(payments.getByRole("heading", { level: 3 })).toHaveText(
    /^Today · /,
  );
  await expect(payments.getByRole("listitem")).toContainText(
    /^Bo Bo paid Aung.*5\.00 USD/,
  );

  const dialog = await openDialog(
    page,
    payments.getByRole("button", {
      name: "Undo payment: Bo Bo paid Aung 5.00 USD",
      exact: true,
    }),
    "Undo payment?",
  );
  await expect(dialog).toContainText(
    "Bo Bo paid Aung 5.00 USD will be removed. The balance will show it as owed again.",
  );

  // An undo error needs a server rejection: a stale page whose payment is
  // already gone. Simulate it with a missing id in the hidden field (no role,
  // label or text, hence the name selector).
  const hiddenId = dialog.locator('input[name="settlementId"]');
  const realId = await hiddenId.inputValue();
  await hiddenId.evaluate((input: HTMLInputElement) => {
    input.value = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
  });
  await dialog.getByRole("button", { name: "Undo payment" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Error: Payment not found",
  );
  await expect(dialog).toBeVisible();
  await expect(payments.getByRole("listitem")).toHaveCount(1);

  // Success: closes, the payment is gone and the line is owed again.
  await hiddenId.evaluate((input: HTMLInputElement, id: string) => {
    input.value = id;
  }, realId);
  await dialog.getByRole("button", { name: "Undo payment" }).click();
  await expect(dialog).toBeHidden();
  await expect(payments).toContainText("No payments recorded yet.");
  await expect(debtLine(lines, "Bo Bo pays Aung 5.00 USD")).toBeVisible();
  await expect(
    (await openTab(page, "Activity")).getByRole("listitem").first(),
  ).toContainText("Undid a payment: Bo Bo paid Aung 5.00 USD");
});

// The Add expense date starts on the browser's today, which only the browser
// knows (the server runs in UTC). Yangon is UTC+6:30: at 20:00 UTC yesterday
// it is already today (UTC) there, so a UTC default would show yesterday.
const YANGON = /^Asia\/(Yangon|Rangoon)$/;

test.describe("expense date", () => {
  test.use({ timezoneId: "Asia/Yangon" });

  test("Add and Edit expense use the browser's local today and time zone; rows sort under date headings", async ({
    page,
  }) => {
    const today = utcDay(0);
    await page.clock.setFixedTime(new Date(`${utcDay(-1)}T20:00:00Z`));
    await createGroup(page, "E2E expense date");
    await addMember(page, "Aung");
    await addMember(page, "Bo Bo");

    // addExpense below opens the same dialog again (openDialog sees it open).
    let dialog = await openAddExpense(page);
    await expect(dateField(dialog)).toHaveAccessibleName(
      `Date ${dayText(today)}`,
    );
    // The server checks the date range in this zone. A hidden input has no
    // role or label, so it is found by its name (no accessible selector).
    // Chromium reports Yangon by its older ICU name, Asia/Rangoon (measured);
    // both name the same zone and the server accepts both.
    await expect(dialog.locator('input[name="timeZone"]')).toHaveValue(YANGON);
    await addExpense(page, "10", "Taxi", "Aung");
    // The list's date heading says Today, from the browser's day (Yangon).
    const headings = (await expenses(page)).getByRole("heading", { level: 3 });
    await expect(headings).toHaveText([`Today · ${shortDayText(today)}`]);

    // After the success the form starts on today again.
    dialog = await openAddExpense(page);
    await expect(dateField(dialog)).toHaveAccessibleName(
      `Date ${dayText(today)}`,
    );
    await dialog.getByLabel("Amount (USD)").fill("20");
    await dialog.getByLabel("Description (optional)").fill("Hotel");
    await dialog
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Bo Bo" })
      .check();

    // An earlier day, added later: listed below Taxi.
    await pickDate(dialog, utcDay(-4));
    await dialog.getByRole("button", { name: "Add expense" }).click();
    await expect(dialog).toBeHidden();
    await expect(headings).toHaveText([
      `Today · ${shortDayText(today)}`,
      new RegExp(`^${shortDayText(utcDay(-4))}( \\d{4})?$`),
    ]);
    await expect((await expenses(page)).getByRole("listitem")).toHaveText([
      /^Taxi/,
      /^Hotel/,
    ]);

    // After a success with a picked day, Add starts on today again (the
    // picker follows the form's reset, like the native input did).
    dialog = await openAddExpense(page);
    await expect(dateField(dialog)).toHaveAccessibleName(
      `Date ${dayText(today)}`,
    );
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();

    // Edit starts from the saved date; an earlier date moves the row down.
    const edit = await openEditExpense(page, await expenses(page), "Taxi");
    await expect(dateField(edit)).toHaveAccessibleName(
      `Date ${dayText(today)}`,
    );
    await expect(edit.locator('input[name="timeZone"]')).toHaveValue(YANGON);
    await pickDate(edit, utcDay(-6));
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(edit).toBeHidden();
    await expect(headings).toHaveText([
      new RegExp(`^${shortDayText(utcDay(-4))}( \\d{4})?$`),
      new RegExp(`^${shortDayText(utcDay(-6))}( \\d{4})?$`),
    ]);
    await expect((await expenses(page)).getByRole("listitem")).toHaveText([
      /^Hotel/,
      /^Taxi/,
    ]);
  });
});

// The DatePicker by keyboard alone (WAI-ARIA date grid), inside the Add
// expense Modal. Browser time zone UTC, so today is utcDay(0) here.
test.describe("date picker keyboard", () => {
  test.use({ timezoneId: "UTC" });

  test("opens, moves and picks by keyboard; Esc closes only the calendar; the list shows the day", async ({
    page,
  }) => {
    await createGroup(page, "E2E date keyboard");
    await addMember(page, "Aung");
    const dialog = await openAddExpense(page);
    await dialog.getByLabel("Amount (USD)").fill("7");
    await dialog.getByLabel("Description (optional)").fill("Snack");
    await dialog
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Aung" })
      .check();

    const field = dateField(dialog);
    const calendar = dialog.getByRole("grid");
    const day = (isoDate: string) =>
      calendar.getByRole("button", { name: longDay(isoDate), exact: true });
    const today = utcDay(0);
    await expect(field).toHaveAccessibleName(`Date ${dayText(today)}`);

    // Enter opens the calendar with focus on the field's day.
    await field.focus();
    await page.keyboard.press("Enter");
    await expect(day(today)).toBeFocused();

    // Today is the latest day: the month's later days and the next month
    // are disabled (none on a month's last day; the unit tests cover it).
    const [year, month, dayOfMonth] = today.split("-").map(Number);
    const daysThisMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    for (let d = 1; d <= daysThisMonth; d++) {
      const iso = `${today.slice(0, 8)}${String(d).padStart(2, "0")}`;
      if (d > dayOfMonth) await expect(day(iso)).toBeDisabled();
      else await expect(day(iso)).toBeEnabled();
    }
    const previousMonth = dialog.getByRole("button", {
      name: "Previous month",
    });
    const nextMonth = dialog.getByRole("button", { name: "Next month" });
    await expect(nextMonth).toBeDisabled();

    // Esc closes the calendar, not the Modal, and returns focus.
    await page.keyboard.press("Escape");
    await expect(calendar).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(field).toBeFocused();

    // Today is the latest day: ArrowRight stays there.
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowRight");
    await expect(day(today)).toBeFocused();

    // The month buttons by keyboard. Focus stays on "Previous month" (that
    // ArrowRight at the edge must not pull it into the grid later). "Next
    // month" back to today's month disables itself, so focus moves to the
    // shown day instead of being lost (then Esc would close the Modal).
    await page.keyboard.press("Shift+Tab");
    await expect(previousMonth).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("heading", { level: 3 })).toHaveText(
      monthHeading(utcDay(-dayOfMonth)),
    );
    await expect(previousMonth).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(nextMonth).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(nextMonth).toBeDisabled();
    // Today's day of month, or the last month's last day if shorter.
    const lastMonthDays = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
    await expect(
      day(
        `${today.slice(0, 8)}${String(Math.min(dayOfMonth, lastMonthDays)).padStart(2, "0")}`,
      ),
    ).toBeFocused();

    // PageDown past the range stops on today. Then 2 days back and a week
    // up (9 days; it crosses into the last month early in a month).
    await page.keyboard.press("PageDown");
    await expect(day(today)).toBeFocused();
    for (const key of ["ArrowLeft", "ArrowLeft", "ArrowUp"]) {
      await page.keyboard.press(key);
    }
    const picked = utcDay(-9);
    await expect(day(picked)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(calendar).toBeHidden();
    await expect(field).toBeFocused();
    await expect(field).toHaveAccessibleName(`Date ${dayText(picked)}`);

    await dialog.getByRole("button", { name: "Add expense" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      (await expenses(page)).getByRole("heading", { level: 3 }),
    ).toHaveText([new RegExp(`^${shortDayText(picked)}( \\d{4})?$`)]);
  });
});

// DESIGN_SYSTEM: touch targets are at least 44px. 7 days of 44px don't fit
// inside the Modal's padding on a phone, so the calendar uses all but
// 8px of that padding there (code-reviewer finding; user's choice). On a phone the Modal is a
// bottom sheet whose body scrolls; the body carries the padding, so it clips
// nothing that spans it. 360px: a common small Android
// width (at 320px 7 × 44px can't fit in the Modal at all).
test.describe("date picker on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("day buttons are at least 44px square and their focus rings stay inside the dialog", async ({
    page,
  }) => {
    await createGroup(page, "E2E date phone");
    await addMember(page, "Aung");
    const dialog = await openAddExpense(page);
    await dateField(dialog).click();
    const calendar = dialog.getByRole("grid");
    await expect(calendar).toBeVisible();

    // The sheet and its scrolling body clip their content at their padding
    // box, so each day's focus ring (2px offset + 2px outline) must fit
    // inside the dialog.
    const inner = await dialog.evaluate((d) => {
      const r = d.getBoundingClientRect();
      const left = r.left + d.clientLeft;
      return { left, right: left + d.clientWidth };
    });
    const RING = 4;
    const days = await calendar.getByRole("button").all();
    expect(days.length).toBeGreaterThanOrEqual(28);
    for (const day of days) {
      const name = (await day.getAttribute("aria-label")) ?? "";
      const box = await day.boundingBox();
      expect(box, name).not.toBeNull();
      expect(box!.width, name).toBeGreaterThanOrEqual(44);
      expect(box!.height, name).toBeGreaterThanOrEqual(44);
      expect(box!.x - RING, name).toBeGreaterThanOrEqual(inner.left);
      expect(box!.x + box!.width + RING, name).toBeLessThanOrEqual(inner.right);
    }

    // A rounded card of its own, 8px inside the dialog on both sides.
    const panel = calendar.locator("xpath=..");
    const card = (await panel.boundingBox())!;
    expect(card.x - inner.left).toBeCloseTo(8, 0);
    expect(inner.right - card.x - card.width).toBeCloseTo(8, 0);
    expect(
      await panel.evaluate((p) => {
        const s = getComputedStyle(p);
        return [s.borderRadius, s.borderWidth];
      }),
    ).toEqual(["12px", "1px"]);

    // No sideways scroll, in the dialog (a fixed top-layer box scrolls by
    // itself), the sheet's scrolling body (the form's parent) or the page.
    expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
      true,
    );
    // The body has no role, label or text of its own (it is only the
    // scrolling box), so it is found as the parent of the Add expense form,
    // which the Modal renders as its direct child.
    const body = dialog.locator("form").locator("..");
    expect(await body.evaluate((b) => b.scrollWidth <= b.clientWidth)).toBe(
      true,
    );
    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBe(360);
  });
});

test("Edit group: a rename closes the dialog and updates title, tab, activity and recent list; a blank name keeps it open", async ({
  page,
}) => {
  await createGroup(page, "E2E rename group");
  const openEditGroup = () =>
    openDialog(
      page,
      page.getByRole("button", { name: "Edit group" }),
      "Edit group",
    );

  // Blank name (VALIDATION on the field): stays open, field error, title kept.
  const dialog = await openEditGroup();
  await expect(dialog.getByLabel("Group name")).toHaveValue("E2E rename group");
  await dialog.getByLabel("Group name").fill("   ");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Error: Name is required")).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "E2E rename group" }),
  ).toBeVisible();
  // Close + reopen: the error and the unsaved text are gone.
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await openEditGroup();
  await expect(dialog.getByText("Error: Name is required")).toHaveCount(0);
  await expect(dialog.getByLabel("Group name")).toHaveValue("E2E rename group");

  // Rename: the dialog closes, and the page shows the new name everywhere.
  await dialog.getByLabel("Group name").fill("  ပုဂံ ခရီးစဉ်  ");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("heading", { level: 1, name: "ပုဂံ ခရီးစဉ်" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("ပုဂံ ခရီးစဉ် · Shinn");
  await expect(
    (await openTab(page, "Activity")).getByText(
      "Renamed the group “E2E rename group” → “ပုဂံ ခရီးစဉ်”",
    ),
  ).toBeVisible();
  // Reopen: starts from the saved name.
  await openEditGroup();
  await expect(dialog.getByLabel("Group name")).toHaveValue("ပုဂံ ခရီးစဉ်");
  await dialog.getByRole("button", { name: "Close" }).click();

  // RememberGroup re-ran with the new name.
  await page.goto("/");
  await expect(
    page
      .getByRole("main")
      .getByRole("region", { name: "Your groups" })
      .getByRole("link", { name: "ပုဂံ ခရီးစဉ်" }),
  ).toBeVisible();
});

test("Rename member: a duplicate name keeps the dialog open; a rename closes it and updates the row, expenses, balance and activity", async ({
  page,
}) => {
  await createGroup(page, "E2E rename member");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  // Aung pays 10.00 USD shared by both (the form's default participants).
  const expenseDialog = await openAddExpense(page);
  await expenseDialog.getByLabel("Amount (USD)").fill("10");
  await expenseDialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await expenseDialog.getByRole("button", { name: "Add expense" }).click();
  await expect(expenseDialog).toBeHidden();
  const openRenameBoBo = async () =>
    openDialog(
      page,
      memberRowButton(await members(page), "Bo Bo"),
      "Edit member",
    );

  // Another member's name in another case (CONFLICT): stays open, alert, typed name kept.
  const dialog = await openRenameBoBo();
  await expect(dialog.getByLabel("Member name")).toHaveValue("Bo Bo");
  await dialog.getByLabel("Member name").fill("aung");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Error: A member named “aung” is already in this group.",
  );
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Member name")).toHaveValue("aung");
  // Close + reopen: the alert and the unsaved text are gone.
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await openRenameBoBo();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByLabel("Member name")).toHaveValue("Bo Bo");

  // Rename: the dialog closes and every list shows the new name.
  // splitEqually(1000, 2) = 500 each, so Chit owes Aung 5.00 USD.
  await dialog.getByLabel("Member name").fill("Chit");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog", { name: "Edit member" })).toHaveCount(
    0,
  );
  await expect(
    (await members(page)).getByText("Chit", { exact: true }),
  ).toBeVisible();
  await expect(
    (await members(page)).getByText("Bo Bo", { exact: true }),
  ).toHaveCount(0);
  // The expense's detail lists the new name.
  const detail = await openExpenseDetail(
    page,
    await expenses(page),
    "No description",
  );
  await expect(detail.getByRole("listitem").nth(1)).toHaveText(
    /^CHChit\s*5\.00 USD\s*owes Aung$/,
  );
  await detail.getByRole("button", { name: "Close" }).click();
  await expect(detail).toBeHidden();
  await expect(
    page.getByRole("region", { name: "Who pays whom" }).getByRole("button", {
      name: "Mark as paid Chit pays Aung 5.00 USD",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    (await openTab(page, "Activity")).getByText("Renamed member Bo Bo → Chit"),
  ).toBeVisible();
  // Reopen (the row's form, now named Chit): starts from the saved name.
  const renameChit = await openDialog(
    page,
    memberRowButton(await members(page), "Chit"),
    "Edit member",
  );
  await expect(renameChit.getByLabel("Member name")).toHaveValue("Chit");
});

test("Delete group: a rejected delete keeps the confirmation open; a delete goes home, drops the group from the recent list, and its link says it was deleted", async ({
  page,
  context,
}) => {
  await createGroup(page, "E2E delete group");
  const groupUrl = page.url();
  const groupId = new URL(groupUrl).pathname.split("/")[2];
  // A group with every kind of row: members, an expense, a payment.
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  const expenseDialog = await openAddExpense(page);
  await expenseDialog.getByLabel("Amount (USD)").fill("10");
  await expenseDialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await expenseDialog.getByRole("button", { name: "Add expense" }).click();
  await expect(expenseDialog).toBeHidden();
  // splitEqually(1000, 2) = 500 each: Bo Bo pays Aung 5.00 USD.
  const balance = page.getByRole("region", { name: "Who pays whom" });
  const settle = await openDialog(
    page,
    balance.getByRole("button", {
      name: "Mark as paid Bo Bo pays Aung 5.00 USD",
      exact: true,
    }),
    "Mark as paid?",
  );
  await settle
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect(balance.getByText("Everyone is settled up")).toBeVisible();
  // RememberGroup listed it on this device.
  const recentIds = () =>
    page.evaluate(() =>
      (
        JSON.parse(localStorage.getItem("shinn.recentGroups") ?? "[]") as {
          id: string;
        }[]
      ).map((entry) => entry.id),
    );
  await expect.poll(recentIds).toContain(groupId);

  const openDeleteView = async () => {
    const dialog = await openDialog(
      page,
      page.getByRole("button", { name: "Edit group" }),
      "Edit group",
    );
    await dialog.getByRole("button", { name: "Delete group…" }).click();
    const confirm = page.getByRole("dialog", { name: "Delete group?" });
    await expect(confirm).toContainText(
      "“E2E delete group” and all its members, expenses, payments and activity will be deleted for everyone with the link. You can restore it from the link for 7 days.",
    );
    return confirm;
  };

  // The confirmation has the link, the way back to a deleted group.
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const confirm = await openDeleteView();
  await expect(confirm.getByLabel("Share link")).toHaveValue(groupUrl);
  await confirm.getByRole("button", { name: "Copy link" }).click();
  await expect(toast(page)).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    groupUrl,
  );

  // No user input can make a delete fail, so force a server rejection: a
  // malformed groupId (VALIDATION). A hidden input has no role, label or
  // text, hence the name selector.
  await confirm
    .locator('input[name="groupId"]')
    .evaluate((input: HTMLInputElement) => {
      input.value = "not-a-uuid";
    });
  await confirm
    .getByRole("button", { name: "Delete group", exact: true })
    .click();
  await expect(confirm.getByRole("alert")).toHaveText("Error: Invalid ID");
  await expect(confirm).toBeVisible();
  await expect(page).toHaveURL(groupUrl);
  // Back returns to the edit view; Close + reopen hides the old alert.
  await confirm.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog", { name: "Edit group" })).toBeVisible();
  await page
    .getByRole("dialog", { name: "Edit group" })
    .getByRole("button", { name: "Close" })
    .click();
  const again = await openDeleteView();
  await expect(again.getByRole("alert")).toHaveCount(0);
  await again.getByRole("button", { name: "Back" }).click();
  await page
    .getByRole("dialog", { name: "Edit group" })
    .getByRole("button", { name: "Close" })
    .click();

  // Closed while the rejected delete is pending: the error reopens the dialog
  // on the delete view with its alert (not on the edit view, which can't show
  // it). The action's POST is held until Esc was pressed (a gate, no sleep).
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route(groupUrl, async (route) => {
    if (isServerAction(route.request())) {
      held += 1;
      await gate;
    }
    await route.continue();
  });
  const pendingConfirm = await openDeleteView();
  await pendingConfirm
    .locator('input[name="groupId"]')
    .evaluate((input: HTMLInputElement) => {
      input.value = "not-a-uuid";
    });
  await pendingConfirm
    .getByRole("button", { name: "Delete group", exact: true })
    .click();
  await expect(
    pendingConfirm.getByRole("button", { name: "Deleting…" }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(pendingConfirm).toBeHidden();
  release();
  await expect(pendingConfirm.getByRole("alert")).toHaveText(
    "Error: Invalid ID",
  );
  await expect(pendingConfirm).toBeVisible();
  // The gate really held the delete's request (and only that one).
  expect(held).toBe(1);
  await page.unroute(groupUrl);

  // Delete: lands on the home page, the group is gone from the recent list.
  await pendingConfirm.getByRole("button", { name: "Back" }).click();
  await page
    .getByRole("dialog", { name: "Edit group" })
    .getByRole("button", { name: "Close" })
    .click();
  const last = await openDeleteView();
  await last.getByRole("button", { name: "Delete group", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Split group costs and see who pays whom",
    }),
  ).toBeVisible();
  // toBeVisible, not only the text: a toast inside a hidden dialog has it too.
  await expect(toast(page).getByText("Group deleted")).toBeVisible();
  expect(await recentIds()).not.toContain(groupId);
  await expect(
    page.getByRole("link", { name: "E2E delete group" }),
  ).toHaveCount(0);
  // The left page (kept hidden by Next) doesn't block this one.
  await page.getByRole("link", { name: "Create a group" }).click();
  await expect(page).toHaveURL(/\/groups\/new$/);

  // The old link says the group was deleted (e2e/restore.spec.ts restores one).
  await page.goto(groupUrl);
  await expect(
    page.getByRole("heading", { level: 1, name: "This group was deleted" }),
  ).toBeVisible();
});

test("a page left with its dialog open has it closed on return, and it opens again", async ({
  page,
}) => {
  // Hydrated first, so the redirect is an in-app navigation and Back keeps the
  // group page hidden; a click before that posts the form and loads a new page.
  await page.goto("/groups/new");
  const create = page.getByRole("button", { name: "Create group" });
  await waitForHydration(create);
  await page.getByLabel("Group name").fill("E2E left dialog");
  await create.click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  const groupUrl = page.url();
  const editGroup = page.getByRole("button", { name: "Edit group" });
  const dialog = await openDialog(page, editGroup, "Edit group");

  await page.goBack();
  await expect(page).toHaveURL(/\/groups\/new$/);
  // New group is on screen (the URL changes first, and the dialog has a
  // "Group name" too). By role: a label also matches the hidden page's field.
  await expect(
    page.getByRole("heading", { level: 1, name: "New group" }),
  ).toBeVisible();
  const name = page.getByRole("textbox", { name: "Group name" });
  await name.click();
  await name.fill("Usable");
  await expect(name).toHaveValue("Usable");

  await page.goForward();
  await expect(page).toHaveURL(groupUrl);
  // The group is on screen again before the dialog is checked.
  await expect(
    page.getByRole("heading", { level: 1, name: "E2E left dialog" }),
  ).toBeVisible();
  await expect(dialog).toBeHidden();
  await openDialog(page, editGroup, "Edit group");
});

test("Add expense with no connection keeps the form as filled in, and a retry saves it once", async ({
  page,
}) => {
  await createGroup(page, "E2E no connection");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");

  const reconnect = await failActions(page);
  const dialog = await openAddExpense(page);
  const paidBy = dialog.getByRole("radiogroup", { name: "Paid by" });
  const sharedBy = dialog.getByRole("group", { name: "Shared by" });
  await dialog.getByLabel("Amount (USD)").fill("12.50");
  await dialog.getByLabel("Description (optional)").fill("Hotel");
  // Not the defaults (today, everyone), which would show without any state.
  await pickDate(dialog, utcDay(-3));
  await paidBy.getByRole("radio", { name: "Bo Bo" }).check();
  await sharedBy.getByRole("checkbox", { name: "Aung" }).uncheck();
  await dialog.getByRole("button", { name: "Add expense" }).click();

  // Its own text: a retry can add the expense twice, so it says to check for a copy.
  await expect(dialog.getByRole("alert")).toHaveText(
    /^Error: Connection problem\. Try again, then check it wasn't added twice\. .*reload the page/,
  );
  await expect(dialog.getByLabel("Amount (USD)")).toHaveValue("12.50");
  await expect(dialog.getByLabel("Description (optional)")).toHaveValue(
    "Hotel",
  );
  await expect(dateField(dialog)).toHaveAccessibleName(
    `Date ${dayText(utcDay(-3))}`,
  );
  await expect(paidBy.getByRole("radio", { name: "Bo Bo" })).toBeChecked();
  await expect(
    sharedBy.getByRole("checkbox", { name: "Aung" }),
  ).not.toBeChecked();
  await expect(sharedBy.getByRole("checkbox", { name: "Bo Bo" })).toBeChecked();

  await reconnect();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await expect((await expenses(page)).getByRole("listitem")).toHaveCount(1);
});

test("Mark as paid closed while pending comes back with the error when the connection fails", async ({
  page,
}) => {
  await createGroup(page, "E2E paid, no connection");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  await addExpenseFor(page, ["Aung", "Bo Bo"], "5", "Aung", "Bo Bo");

  // Holds the action's request until release(), then fails it.
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route("**/groups/*", async (route) => {
    if (!isServerAction(route.request())) return route.continue();
    held += 1;
    await gate;
    await route.abort("internetdisconnected");
  });

  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: /^Mark as paid / }),
    "Mark as paid?",
  );
  await dialog
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect.poll(() => held).toBe(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  release();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toHaveText(CONNECTION_FAILED);
});

/** Six members and 6.00 USD paid by Aung for all: five lines of 1.00 to Aung. */
async function fiveLines(page: Page) {
  for (const name of ["Aung", "Bo Bo", "Chit", "Daw Mya", "Ei Ei", "Hla"])
    await addMember(page, name);
  const add = await openAddExpense(page);
  await add.getByLabel("Amount (USD)").fill("6");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
  const lines = page
    .getByRole("list", { name: "Who pays whom" })
    .getByRole("listitem");
  await expect(lines).toHaveCount(3);
  return lines;
}

test("an error on a folded payment line opens the list and its dialog", async ({
  page,
}) => {
  await createGroup(page, "E2E folded line, no connection");
  const lines = await fiveLines(page);
  await page.getByRole("button", { name: "Show all 5" }).click();
  await expect(lines).toHaveCount(5);

  // Holds the action's request until release(), then fails it.
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route("**/groups/*", async (route) => {
    if (!isServerAction(route.request())) return route.continue();
    held += 1;
    await gate;
    await route.abort("internetdisconnected");
  });
  const dialog = await openDialog(
    page,
    lines.last().getByRole("button", { name: /^Mark as paid / }),
    "Mark as paid?",
  );
  await dialog
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect.poll(() => held).toBe(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Show fewer" }).click();
  await expect(lines).toHaveCount(3);

  // Folded away, its dialog would be open but drawn nowhere.
  release();
  await expect(dialog.getByRole("alert")).toHaveText(CONNECTION_FAILED);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(lines).toHaveCount(5);
});

test("a line whose dialog is open when a refresh moves it past the third opens the list", async ({
  page,
}) => {
  await createGroup(page, "E2E moved line");
  const lines = await fiveLines(page);
  await page.getByRole("button", { name: "Show all 5" }).click();
  await expect(lines).toHaveCount(5);
  // The order of equal amounts follows the random ids, so read who is where.
  const debtors: string[] = [];
  for (const line of await lines.all())
    debtors.push(
      /([A-Z][A-Za-z ]*) pays Aung/.exec(await line.innerText())![1],
    );
  await page.getByRole("button", { name: "Show fewer" }).click();
  await expect(lines).toHaveCount(3);

  // An expense that makes the last two owe the most, its request held.
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route("**/groups/*", async (route) => {
    if (!isServerAction(route.request())) return route.continue();
    held += 1;
    await gate;
    await route.continue();
  });
  const add = await openAddExpense(page);
  await add.getByLabel("Amount (USD)").fill("30");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  const sharedBy = add.getByRole("group", { name: "Shared by" });
  for (const name of ["Aung", ...debtors.slice(0, 3)])
    await sharedBy.getByRole("checkbox", { name, exact: true }).uncheck();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect.poll(() => held).toBe(1);
  await page.keyboard.press("Escape");
  await expect(add).toBeHidden();

  // Line 3's dialog is open when the refresh makes it line 5.
  const dialog = await openDialog(
    page,
    lines.nth(2).getByRole("button", { name: /^Mark as paid / }),
    "Mark as paid?",
  );
  release();
  await expect(page.getByText("5 payments settle everything")).toBeVisible();
  await expect(page.getByText("36.00 spent")).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(`${debtors[2]} paid Aung 1.00 USD`);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(lines).toHaveCount(5);
  await expect(lines.last()).toContainText(`${debtors[2]} pays Aung 1.00 USD`);
});

test("every other group page form stays open with the error when the connection fails", async ({
  page,
}) => {
  await createGroup(page, "E2E others, no connection");
  await addMember(page, "Aung");
  await addMember(page, "Bo Bo");
  await addMember(page, "Chit"); // in no expense, so it can be removed
  await addExpenseFor(page, ["Aung", "Bo Bo", "Chit"], "5", "Aung", "Bo Bo");
  const settle = await openDialog(
    page,
    page.getByRole("button", { name: /^Mark as paid / }),
    "Mark as paid?",
  );
  await settle
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect(settle).toBeHidden();

  await failActions(page);
  const submit = async (dialog: Locator, name: string) => {
    await dialog.getByRole("button", { name, exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText(CONNECTION_FAILED);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  };

  const add = await openAddMember(page);
  await add.getByLabel("Member name").fill("Daw Mya");
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(add.getByRole("alert")).toHaveText(CONNECTION_FAILED);
  await expect(add.getByLabel("Member name")).toHaveValue("Daw Mya");
  await add.getByRole("button", { name: "Close" }).click();

  const list = await members(page);
  const rename = await openDialog(
    page,
    memberRowButton(list, "Chit"),
    "Edit member",
  );
  await rename.getByLabel("Member name").fill("Chit Chit");
  await rename.getByRole("button", { name: "Save" }).click();
  await expect(rename.getByRole("alert")).toHaveText(CONNECTION_FAILED);
  await expect(rename.getByLabel("Member name")).toHaveValue("Chit Chit");
  await rename.getByRole("button", { name: "Close" }).click();
  await submit(await openRemoveMember(page, list, "Chit"), "Remove member");

  const undo = await openDialog(
    page,
    (await openTab(page, "Payments")).getByRole("button", {
      name: /^Undo payment: /,
    }),
    "Undo payment?",
  );
  await submit(undo, "Undo payment");

  const openGroup = () =>
    openDialog(
      page,
      page.getByRole("button", { name: "Edit group" }),
      "Edit group",
    );
  const group = await openGroup();
  await group.getByLabel("Group name").fill("Renamed");
  await group.getByRole("button", { name: "Save" }).click();
  await expect(group.getByRole("alert")).toHaveText(CONNECTION_FAILED);
  await expect(group.getByLabel("Group name")).toHaveValue("Renamed");
  await group.getByRole("button", { name: "Close" }).click();
  await (await openGroup()).getByRole("button", { name: /^Delete/ }).click();
  await submit(
    page.getByRole("dialog", { name: "Delete group?" }),
    "Delete group",
  );

  const edit = await openEditExpense(
    page,
    await expenses(page),
    "No description",
  );
  await edit.getByLabel("Amount (USD)").fill("7");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByRole("alert")).toHaveText(CONNECTION_FAILED);
  await expect(edit.getByLabel("Amount (USD)")).toHaveValue("7");
  await edit.getByRole("button", { name: "Delete…" }).click();
  await submit(
    page.getByRole("dialog", { name: "Delete expense?" }),
    "Delete expense",
  );
});
