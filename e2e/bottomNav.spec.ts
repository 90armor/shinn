import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  expenseRowButton,
  isServerAction,
  openDialog,
  openTab,
  steppedBack,
  toast,
  waitForHydration,
  type GroupTab,
} from "./helpers";

// Below md the group page's tabs are a glass bar at the bottom of the screen
// with a round "+" (Add expense) beside it, and each tab is a screen of its
// own (user, 2026-12-30, after the Claude app).
test.describe.configure({ mode: "parallel" });

test.use({ viewport: { width: 375, height: 600 } });

const MEMBERS = ["Aung", "Bo Bo", "Chit", "Daw", "Ei Ei", "Hla", "Khin", "Su"];

async function createGroup(page: Page, name: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: "USD" }).check();
  for (const member of MEMBERS) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
}

/** 24.00 USD paid by Aung for all 8: 7 payments of 3.00 to Aung. */
async function addExpense(page: Page, description: string) {
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (USD)").fill("24.00");
  await dialog.getByLabel("Description (optional)").fill(description);
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
}

const list = (page: Page) =>
  page.getByRole("tablist", { name: "Group details" });
const card = (page: Page) =>
  page.getByRole("region", { name: "Who pays whom" });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true, level: 2 });
const barTitle = (page: Page) => page.locator("[data-bar-title]:visible");

test("each tab is a screen: its own heading at the top, the cards only on Expenses", async ({
  page,
}) => {
  await createGroup(page, "E2E screens");
  await addExpense(page, "Coffee");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(card(page)).toBeVisible();
  await expect(barTitle(page)).toHaveCount(0);

  for (const name of ["Members", "Payments", "Activity"] as const) {
    await openTab(page, "Expenses");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await openTab(page, name);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(card(page)).toBeHidden();
    // Where the group's name is on Expenses.
    expect((await heading(page, name).boundingBox())!.y).toBeCloseTo(74, -1);
    await expect(barTitle(page)).toHaveText("E2E screens");
    await expect(addExpenseOpener(page)).toBeVisible();
  }
  await openTab(page, "Members");
  await expect(page.getByText("8 people in this group")).toBeVisible();

  await openTab(page, "Expenses");
  await expect(card(page)).toBeVisible();
  await expect(barTitle(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Repeat…" })).toBeVisible();
});

test("the bar fits every phone, floats over the bottom edge, and covers nothing at the end", async ({
  page,
}) => {
  await createGroup(page, "E2E bar fits");
  await addExpense(page, "Coffee");
  const added = toast(page).getByText("Expense added");
  await expect(added).toBeVisible();
  const toastBox = (await toast(page).boundingBox())!;
  expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(
    (await list(page).boundingBox())!.y,
  );

  for (const width of [320, 360, 375, 440, 700]) {
    await page.setViewportSize({ width, height: 600 });
    const add = (await addExpenseOpener(page).boundingBox())!;
    expect([add.y, add.width, add.height], `${width}`).toEqual([532, 52, 52]);
    // The longest labels; only the open tab shows its own.
    for (const open of ["Payments", "Expenses", "Members"] as const) {
      await openTab(page, open);
      const at = `${open} at ${width}`;
      const bar = (await list(page).boundingBox())!;
      expect([bar.y, bar.height], at).toEqual([532, 52]);
      expect(bar.x, at).toBeGreaterThanOrEqual(12);
      expect(add.x - bar.x - bar.width, at).toBeGreaterThanOrEqual(6);
      expect(add.x - bar.x - bar.width, at).toBeLessThanOrEqual(10.1);
      // The two in the middle, and the + where it was on the last tab.
      expect(width - add.x - 52, at).toBeCloseTo(bar.x, 0);
      expect((await addExpenseOpener(page).boundingBox())!.x, at).toBe(add.x);
      const tabs = await list(page)
        .getByRole("tab")
        .evaluateAll((all) =>
          all.map((tab) => {
            const label = tab.querySelector("[data-label]")!;
            const box = tab.getBoundingClientRect();
            const words = label.getBoundingClientRect();
            return {
              label: words.width > 1 ? label.getAttribute("data-label") : "",
              left: box.left,
              right: box.right,
              height: box.height,
              // Room between the label and the pill's end.
              room: box.right - words.right,
            };
          }),
        );
      expect(tabs.map((tab) => tab.label).filter(Boolean), at).toEqual([open]);
      expect(tabs.find((tab) => tab.label)!.room, at).toBeGreaterThan(6);
      // Easy to tap, side by side, all inside the bar.
      for (const [i, tab] of tabs.entries()) {
        expect(tab.right - tab.left, at).toBeGreaterThanOrEqual(43.9);
        expect(tab.height, at).toBeGreaterThanOrEqual(43.9);
        if (i)
          expect(tab.left, at).toBeGreaterThanOrEqual(tabs[i - 1].right - 0.1);
      }
      expect(tabs[3].right, at).toBeLessThanOrEqual(bar.x + bar.width);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }

  await page.setViewportSize({ width: 375, height: 600 });
  await openTab(page, "Expenses");
  const bar = (await list(page).boundingBox())!;
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const row = (await expenseRowButton(
    page.getByRole("tabpanel", { name: "Expenses" }),
    "Coffee",
  ).boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual(bar.y);

  // Tab: nothing gets the focus behind the bar (WCAG 2.4.11).
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Group menu" }).focus();
  const reached: string[] = [];
  for (let i = 0; i < 40 && !reached.at(-1)?.startsWith("Coffee"); i++) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    if (await focused.evaluate((el) => !!el.closest("[data-bottom-bar]")))
      continue;
    reached.push(await focused.innerText());
    // The panel itself is taller than the screen.
    if ((await focused.getAttribute("role")) === "tabpanel") continue;
    const box = (await focused.boundingBox())!;
    expect(box.y + box.height, reached.at(-1)).toBeLessThanOrEqual(bar.y);
  }
  expect(reached.filter((text) => text.startsWith("Mark paid"))).toHaveLength(
    3,
  );
  expect(reached.at(-1)).toContain("Coffee");
});

test("a new group: Get started over Members, no second Add expense; the first expense opens Expenses", async ({
  page,
}) => {
  await createGroup(page, "E2E nav start");
  const start = page.getByRole("region", { name: "Get started" });
  await expect(start).toBeVisible();
  await expect(page.getByRole("tab", { name: "Members" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(addExpenseOpener(page)).toHaveCount(1);
  await openTab(page, "Expenses");
  await expect(start).toBeVisible();
  await openTab(page, "Activity");
  await expect(start).toBeHidden();
  await openTab(page, "Members");

  await addExpense(page, "Coffee");
  await expect(page.getByRole("tab", { name: "Expenses" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(card(page)).toBeVisible();
});

test("+ on another screen keeps one draft, also after turning to a wide screen", async ({
  page,
}) => {
  await createGroup(page, "E2E one draft");
  await addExpense(page, "Coffee");
  await openTab(page, "Activity");
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Description (optional)").fill("Kept draft");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await steppedBack(page);
  // The + it was opened from has the focus back.
  await expect(addExpenseOpener(page)).toBeFocused();

  await page.setViewportSize({ width: 1024, height: 700 });
  // The card shows on every tab there, with its own button.
  await expect(card(page)).toBeVisible();
  await expect(addExpenseOpener(page)).toHaveCount(1);
  await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(dialog.getByLabel("Description (optional)")).toHaveValue(
    "Kept draft",
  );
});

test("a payment that fails after its screen was left opens the screen and its dialog again", async ({
  page,
}) => {
  await createGroup(page, "E2E late error");
  await addExpense(page, "Coffee");
  const { held, release } = await holdActions(page, "fail");
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Paid only part of it…" }),
    "Record a part payment",
  );
  await dialog.getByRole("radio").first().check();
  await dialog.getByLabel("Amount paid (USD)").fill("1.00");
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await expect.poll(() => held.count).toBe(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await openTab(page, "Activity");
  release();
  await expect(page.getByRole("tab", { name: "Expenses" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert").first()).toBeVisible();
});

test("from md up: underline tabs on the page, one Add expense in the card, no bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 500 });
  await createGroup(page, "E2E wide tabs");
  await addExpense(page, "Coffee");
  // To the end, so a click on a tab need not scroll to it.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  for (const name of ["Members", "Activity"] satisfies GroupTab[]) {
    await openTab(page, name);
    // The page does not jump to its top.
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(card(page)).toBeVisible();
    await expect(heading(page, name)).toBeHidden();
  }
  await expect(addExpenseOpener(page)).toHaveCount(1);
  const tabs = (await list(page).boundingBox())!;
  const cardBox = (await card(page).boundingBox())!;
  expect(tabs.y).toBeGreaterThan(cardBox.y + cardBox.height);
  await expect(page.locator('.edge-fade[data-edge="bottom"]')).toBeHidden();
});

/** Holds the next Server Actions; the returned function lets them go on. */
async function holdActions(page: Page, then: "fail" | "go on") {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const held = { count: 0 };
  await page.route(/\/groups\/[0-9a-f-]{36}/, async (route) => {
    if (!isServerAction(route.request())) return route.fallback();
    held.count += 1;
    await gate;
    if (then === "fail") await route.abort("internetdisconnected");
    else await route.fallback();
  });
  return { held, release };
}

// A dialog in a panel that gets hidden would block the page unseen.
test("the first expense lands while Add member is open: it closes, the page works, the name is kept", async ({
  page,
}) => {
  await createGroup(page, "E2E late save");
  const { held, release } = await holdActions(page, "go on");
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (USD)").fill("24.00");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect.poll(() => held.count).toBe(1);
  await page.keyboard.press("Escape");
  await expect(add).toBeHidden();
  await steppedBack(page);
  const opener = page.getByRole("button", { name: "Add member" });
  const member = await openDialog(page, opener, "Add member");
  await member.getByLabel("Member name").fill("Thida");
  release();

  await expect(card(page)).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await openTab(page, "Members");
  await openDialog(page, opener, "Add member");
  await expect(member.getByLabel("Member name")).toHaveValue("Thida");
});

test("a payment fails while Add member is open: only the payment's dialog is left", async ({
  page,
}) => {
  await createGroup(page, "E2E two dialogs");
  await addExpense(page, "Coffee");
  const { held, release } = await holdActions(page, "fail");
  const part = await openDialog(
    page,
    page.getByRole("button", { name: "Paid only part of it…" }),
    "Record a part payment",
  );
  await part.getByRole("radio").first().check();
  await part.getByLabel("Amount paid (USD)").fill("1.00");
  await part.getByRole("button", { name: "Save payment" }).click();
  await expect.poll(() => held.count).toBe(1);
  await page.keyboard.press("Escape");
  await expect(part).toBeHidden();
  await steppedBack(page);
  await openTab(page, "Members");
  await openDialog(
    page,
    page.getByRole("button", { name: "Add member" }),
    "Add member",
  );
  release();
  await expect(part).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await part.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await openTab(page, "Activity");
});

test("a member fails while a payment's dialog is open: Members opens, only its dialog is left", async ({
  page,
}) => {
  await createGroup(page, "E2E card dialog");
  await addExpense(page, "Coffee");
  const { held, release } = await holdActions(page, "fail");
  await openTab(page, "Members");
  const member = await openDialog(
    page,
    page.getByRole("button", { name: "Add member" }),
    "Add member",
  );
  await member.getByLabel("Member name").fill("Thida");
  await member.getByRole("button", { name: "Add member" }).click();
  await expect.poll(() => held.count).toBe(1);
  await page.keyboard.press("Escape");
  await expect(member).toBeHidden();
  await steppedBack(page);
  await openTab(page, "Expenses");
  await openDialog(
    page,
    page.getByRole("button", { name: "Paid only part of it…" }),
    "Record a part payment",
  );
  release();
  await expect(member).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
});

test("a phone turned upright with a card's dialog open still shows the dialog", async ({
  page,
}) => {
  await createGroup(page, "E2E turned");
  await addExpense(page, "Coffee");
  await openTab(page, "Activity");
  // An iPhone 17 Pro Max held sideways: the cards show on every tab.
  await page.setViewportSize({ width: 956, height: 440 });
  const part = await openDialog(
    page,
    page.getByRole("button", { name: "Paid only part of it…" }),
    "Record a part payment",
  );
  await page.setViewportSize({ width: 440, height: 894 });
  await expect(part).toBeVisible();
  await part.getByRole("button", { name: "Close" }).click();
  await openTab(page, "Members");
});
