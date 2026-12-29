import {
  expect,
  test,
  type Browser,
  type Page,
  type Request,
} from "@playwright/test";
import {
  addExpenseOpener,
  isGroupCheck,
  isServerAction,
  openDialog,
  openEditExpense,
  openTab,
  waitForHydration,
  steppedBack,
} from "./helpers";

// What a friend changes shows on an open group page without a reload
// (KeepGroupCurrent). `page` has Playwright's clock, so 15 s is not waited
// for; the friend has another browser context.

const CHECK_MS = 15_000;

/** A group with two members, open on `page`; returns its URL. */
async function createGroup(page: Page, name: string): Promise<string> {
  await page.clock.install();
  await page.goto("/groups/new");
  const create = page.getByRole("button", { name: "Create group" });
  await waitForHydration(create);
  await page.getByLabel("Group name").fill(name);
  const box = page.getByLabel("Who's in it?", { exact: true });
  for (const member of ["Aung", "Bo Bo"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await create.click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  return page.url();
}

async function openAsFriend(browser: Browser, url: string): Promise<Page> {
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(url);
  return friend;
}

async function addExpense(page: Page, description: string) {
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByRole("textbox", { name: /^Amount/ }).fill("900");
  await dialog.getByLabel("Description (optional)").fill(description);
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
}

/** The Expenses tab with its count, visible whichever tab is open. */
function expensesTab(page: Page, count: number) {
  return page.getByRole("tab", { name: `Expenses ${count}` });
}

/** What the browser does when the tab is hidden or shown again. */
async function setTabShown(page: Page, shown: boolean) {
  await page.evaluate(
    (state) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => state,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    },
    shown ? "visible" : "hidden",
  );
}

function collectChecks(page: Page): Request[] {
  const checks: Request[] = [];
  page.on("request", (request) => {
    if (isGroupCheck(request)) checks.push(request);
  });
  return checks;
}

test("a friend's expense shows within 15 s on the tab that is open, and when the browser tab is shown again", async ({
  page,
  browser,
}) => {
  const url = await createGroup(page, "E2E updates");
  // Not the first expense: that one swaps the page's cards and tabs.
  await addExpense(page, "Mine");
  await openTab(page, "Members");
  const friend = await openAsFriend(browser, url);

  await addExpense(friend, "Lunch");
  await expect(expensesTab(page, 1)).toBeVisible();
  await page.clock.runFor(CHECK_MS);
  await expect(expensesTab(page, 2)).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Members/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // A hidden tab asks nothing, however long; shown again, it catches up.
  await setTabShown(page, false);
  const checks = collectChecks(page);
  await addExpense(friend, "Taxi");
  await page.clock.runFor(4 * CHECK_MS);
  expect(checks).toHaveLength(0);
  await setTabShown(page, true);
  await expect(expensesTab(page, 3)).toBeVisible();
  await friend.context().close();
});

test("an open dialog is left alone, and the change shows after it closes", async ({
  page,
  browser,
}) => {
  const url = await createGroup(page, "E2E updates dialog");
  await addExpense(page, "Mine");
  const friend = await openAsFriend(browser, url);

  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  const description = dialog.getByLabel("Description (optional)");
  await description.fill("Half typed");
  const checks = collectChecks(page);
  await addExpense(friend, "Lunch");
  await page.clock.runFor(2 * CHECK_MS);
  expect(checks).toHaveLength(0);
  await expect(description).toHaveValue("Half typed");

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
  await page.clock.runFor(CHECK_MS);
  await expect(expensesTab(page, 2)).toBeVisible();
  // The draft of a closed Add expense is still there after the refresh.
  await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(description).toHaveValue("Half typed");
  await friend.context().close();
});

test("a check without a connection leaves the page as it is, and a later one catches up", async ({
  page,
  browser,
}) => {
  const url = await createGroup(page, "E2E updates offline");
  await addExpense(page, "Mine");
  const friend = await openAsFriend(browser, url);
  await addExpense(friend, "Lunch");

  // Every request fails, not only the check: a fallback page load would too.
  await page.context().setOffline(true);
  // A full page load would drop this mark.
  await page.evaluate(() => {
    (window as unknown as { __noReload: boolean }).__noReload = true;
  });
  const failed = page.waitForEvent("requestfailed", isGroupCheck);
  await page.clock.runFor(CHECK_MS);
  await failed;
  await expect(expensesTab(page, 1)).toBeVisible();

  await page.context().setOffline(false);
  await page.clock.runFor(CHECK_MS);
  await expect(expensesTab(page, 2)).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { __noReload?: boolean }).__noReload,
    ),
  ).toBe(true);
  await friend.context().close();
});

test("a check that hangs is not joined by more, so a save waits for one at most", async ({
  page,
}) => {
  const url = await createGroup(page, "E2E updates hang");
  await addExpense(page, "Mine");
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    if (isGroupCheck(route.request())) await gate;
    await route.continue();
  });
  const checks = collectChecks(page);
  await page.clock.runFor(4 * CHECK_MS);
  await expect.poll(() => checks.length).toBe(1);

  // The save goes out right after it: queued checks would come first.
  await openDialog(page, addExpenseOpener(page), "Add expense");
  const save = page.waitForRequest(isServerAction);
  const dialog = page.getByRole("dialog", { name: "Add expense" });
  await dialog.getByRole("textbox", { name: /^Amount/ }).fill("900");
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  release();
  await save;
  expect(checks).toHaveLength(1);
  await expect(expensesTab(page, 2)).toBeVisible();
});

// The one change that can reach an open dialog: its check was already sent.
test("a member who arrives while Add expense is open counts in each person's part", async ({
  page,
  browser,
}) => {
  const url = await createGroup(page, "E2E updates preview");
  await addExpense(page, "Mine");
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    if (isGroupCheck(route.request())) await gate;
    await route.continue();
  });
  const checks = collectChecks(page);
  await page.clock.runFor(CHECK_MS);
  await expect.poll(() => checks.length).toBe(1);

  const friend = await openAsFriend(browser, url);
  const members = await openTab(friend, "Members");
  const add = await openDialog(
    friend,
    members.getByRole("button", { name: "Add member" }),
    "Add member",
  );
  await add.getByLabel("Member name").fill("Chit");
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(add).toBeHidden();
  await friend.context().close();

  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByRole("textbox", { name: /^Amount/ }).fill("900");
  // 900 / 2, then / 3.
  await expect(dialog.getByText(/^450\b.* each$/)).toBeVisible();
  release();
  await expect(dialog.getByRole("checkbox", { name: "Chit" })).toBeChecked();
  await expect(dialog.getByText(/^300\b.* each$/)).toBeVisible();
});

/**
 * Edit expense open on `page` with 900, and a check on its way that brings a
 * friend's 1,200 to the page behind it once `release` is called.
 */
async function openEditBeforeFriendsChange(
  page: Page,
  browser: Browser,
  name: string,
) {
  const url = await createGroup(page, name);
  await addExpense(page, "Mine");
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    if (isGroupCheck(route.request())) await gate;
    await route.continue();
  });
  const checks = collectChecks(page);
  await page.clock.runFor(CHECK_MS);
  await expect.poll(() => checks.length).toBe(1);

  const friend = await openAsFriend(browser, url);
  const theirs = await openEditExpense(
    friend,
    await openTab(friend, "Expenses"),
    "Mine",
  );
  await theirs.getByRole("textbox", { name: /^Amount/ }).fill("1200");
  await theirs.getByRole("button", { name: "Save" }).click();
  await expect(theirs).toBeHidden();
  await friend.context().close();

  const mine = await openEditExpense(
    page,
    await openTab(page, "Expenses"),
    "Mine",
  );
  return { url, mine, release };
}

// Behind an open modal dialog, so no role finds it: by CSS.
function rowBehindDialog(page: Page) {
  return page.locator("main button", { hasText: "Mine" }).first();
}

// The page behind the dialog is newer then, but the form is not, so its save
// must still be refused.
test("a friend's edit that arrives while Edit expense is open is not overwritten", async ({
  page,
  browser,
}) => {
  const { mine, release } = await openEditBeforeFriendsChange(
    page,
    browser,
    "E2E updates edit",
  );
  release();
  await expect(rowBehindDialog(page)).toContainText("1,200");
  await expect(mine.getByRole("textbox", { name: /^Amount/ })).toHaveValue(
    /^900/,
  );
  await mine.getByLabel("Description (optional)").fill("Ours");
  await mine.getByRole("button", { name: "Save" }).click();
  await expect(mine.getByRole("alert")).toContainText("Not saved yet");
  await expect(mine.getByRole("textbox", { name: /^Amount/ })).toHaveValue(
    /^1,200/,
  );
});

// The refusal comes back to the form it was sent from, so what changed can
// still be told and the old amount is not saved as if it were new.
test("a refused edit that answers after Close and Edit again still says what changed", async ({
  page,
  browser,
}) => {
  const { url, mine, release } = await openEditBeforeFriendsChange(
    page,
    browser,
    "E2E updates late edit",
  );
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  let saves = 0;
  await page.route(url, async (route) => {
    if (!isServerAction(route.request())) return route.fallback();
    saves += 1;
    await answered;
    await route.continue();
  });
  await mine.getByLabel("Description (optional)").fill("Ours");
  await mine.getByRole("button", { name: "Save" }).click();
  // Actions queue: the save is sent once the check is done.
  release();
  await expect.poll(() => saves).toBe(1);
  await page.keyboard.press("Escape");
  await expect(mine).toBeHidden();
  // The row still says 900: React shows the check's news with the save's answer.
  await openEditExpense(page, await openTab(page, "Expenses"), "Mine");
  answer();
  await expect(mine.getByRole("alert")).toContainText(/900\S* → 1,200/);
  await expect(mine.getByRole("textbox", { name: /^Amount/ })).toHaveValue(
    /^1,200/,
  );
  await expect(mine.getByLabel("Description (optional)")).toHaveValue("Ours");
});

test("a check that finds no change does not send the page again", async ({
  page,
}) => {
  await createGroup(page, "E2E updates same");
  await addExpense(page, "Mine");
  const checked = page.waitForEvent("requestfinished", isGroupCheck);
  await page.clock.runFor(CHECK_MS);
  const response = await (await checked).response();
  expect(response?.status()).toBe(200);
  expect(await response?.text()).not.toContain("E2E updates same");
});

test("a group a friend deleted turns into This group was deleted", async ({
  page,
  browser,
}) => {
  const url = await createGroup(page, "E2E updates deleted");
  const friend = await openAsFriend(browser, url);
  const edit = await openDialog(
    friend,
    friend.getByRole("button", { name: "Edit group" }),
    "Edit group",
  );
  await edit.getByRole("button", { name: "Delete group…" }).click();
  await friend
    .getByRole("dialog", { name: "Delete group?" })
    .getByRole("button", { name: "Delete group", exact: true })
    .click();
  await expect(friend).toHaveURL(/\/$/);

  await page.clock.runFor(CHECK_MS);
  await expect(
    page.getByRole("heading", { level: 1, name: "This group was deleted" }),
  ).toBeVisible();
  await friend.context().close();
});

test("Back to a group page asks at once, also after a page was left with its dialog open", async ({
  page,
  browser,
}) => {
  const url = await createGroup(page, "E2E updates back");
  await addExpense(page, "Mine");
  const friend = await openAsFriend(browser, url);

  await openDialog(
    page,
    page.getByRole("button", { name: "Edit group" }),
    "Edit group",
  );
  // Back alone closes the dialog; a jump over two entries leaves with it open.
  await page.evaluate(() => window.history.go(-2));
  await expect(
    page.getByRole("heading", { level: 1, name: "New group" }),
  ).toBeVisible();
  await addExpense(friend, "Lunch");
  await page.goForward();
  await expect(expensesTab(page, 2)).toBeVisible();
  await friend.context().close();
});
