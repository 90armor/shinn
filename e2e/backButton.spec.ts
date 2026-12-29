import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  isServerAction,
  openDialog,
  steppedBack,
  waitForHydration,
} from "./helpers";

// The browser's Back with a dialog open closes the dialog, not the page. Which
// entry is added or stepped off when is unit-tested (dialogHistory.test.ts);
// here: the real history, with Next's own listener and refreshes.
test.use({ viewport: { width: 375, height: 812 } });

/** An MMK group with one expense, reached from Home, so Back leads there. */
async function createGroup(page: Page, name: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  for (const member of ["Aung", "Su"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("3000");
  await add.getByLabel("Description (optional)").fill("Lunch");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
  await steppedBack(page);
  const url = page.url();
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name }).click();
  await expect(page).toHaveURL(url);
  return url;
}

/** Our place in the browser's history; nothing on the page shows it. */
const historyIndex = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { navigation: { currentEntry: { index: number } } })
        .navigation.currentEntry.index,
  );

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

test("Back closes Add expense and keeps the draft; the next Back leaves the page", async ({
  page,
}) => {
  const url = await createGroup(page, "E2E back draft");
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("12000");
  await page.goBack();
  await expect(add).toBeHidden();
  await expect(page).toHaveURL(url);
  await expect(heading(page, "E2E back draft")).toBeVisible();

  await addExpenseOpener(page).click();
  await expect(add.getByLabel("Amount (MMK)")).toHaveValue("12,000");
  // Saved: the page refreshes and the dialog's entry goes, so one Back leaves.
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Su" })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
  await expect(page.getByText("15,000 spent")).toBeVisible();
  await steppedBack(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: "Your groups", level: 1 }),
  ).toBeVisible();
});

test("a dialog closed with its ✕, or handed over from Repeat…, leaves no extra Back press", async ({
  page,
}) => {
  const url = await createGroup(page, "E2E back close");
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByRole("button", { name: "Close" }).click();
  await expect(add).toBeHidden();
  await steppedBack(page);

  const repeat = await openDialog(
    page,
    page.getByRole("button", { name: "Repeat…" }),
    "Repeat an expense",
  );
  await repeat.getByRole("button", { name: /^Lunch/ }).click();
  await expect(add.getByLabel("Amount (MMK)")).toHaveValue("3,000");
  await page.goBack();
  await expect(add).toBeHidden();
  await expect(repeat).toBeHidden();
  await expect(page).toHaveURL(url);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test("the Menu: Back closes it, and a link in it returns here in one Back", async ({
  page,
}) => {
  await createGroup(page, "E2E back menu");
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  const opener = page.getByRole("button", { name: "Menu", exact: true });
  const menu = await openDialog(page, opener, "Menu");
  await page.goBack();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(/\/$/);

  const home = await historyIndex(page);
  await opener.click();
  await menu.getByRole("link", { name: "About and privacy" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(menu).toBeHidden();
  // Right after Home: the Menu's own entry is not left between them.
  expect(await historyIndex(page)).toBe(home + 1);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(menu).toBeHidden();
  // Nothing in the way: the page takes clicks.
  await page.getByRole("main").getByRole("link", { name: "New group" }).click();
  await expect(page).toHaveURL(/\/groups\/new$/);
});

test("Back after Delete group does not return to the deleted group", async ({
  page,
}) => {
  await createGroup(page, "E2E back delete");
  await openDialog(
    page,
    page.getByRole("button", { name: "Group menu" }),
    "E2E back delete",
  );
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Delete group…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete group?" });
  await confirm.getByRole("button", { name: "Delete group" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("This group was deleted")).toHaveCount(0);
});

test("Create group still opens the group when the Menu is opened and closed, or open, meanwhile", async ({
  page,
}) => {
  for (const close of [true, false]) {
    await page.goto("/groups/new");
    const create = page.getByRole("button", { name: "Create group" });
    await waitForHydration(create);
    await page.getByLabel("Group name").fill(`E2E back create ${close}`);
    let letGo = () => {};
    const held = new Promise<void>((resolve) => (letGo = resolve));
    await page.route("**/groups/new", async (route) => {
      if (isServerAction(route.request())) await held;
      await route.continue();
    });
    await create.click();
    await expect(page.getByRole("button", { name: "Creating…" })).toBeVisible();
    const menu = await openDialog(
      page,
      page.getByRole("button", { name: "Menu", exact: true }),
      "Menu",
    );
    if (close) {
      await page.goBack();
      await expect(menu).toBeHidden();
    }
    letGo();
    await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
    await expect(heading(page, `E2E back create ${close}`)).toBeVisible();
    await expect(menu).toBeHidden();
    // The address stays the new group's once the dust has settled.
    await page.reload();
    await expect(heading(page, `E2E back create ${close}`)).toBeVisible();
    await page.unrouteAll();
  }
});
