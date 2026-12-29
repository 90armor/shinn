import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  addExpenseOpener,
  countServerActions,
  isServerAction,
  markPaid,
  openDialog,
  openTab,
  steppedBack,
  toast,
  waitForHydration,
} from "./helpers";

// Mark as paid saves on one press, with no dialog: what stops a second or a
// stray press from recording another payment (SettleLines, repeatTap), what
// the toast says, and where the focus goes. Time is stopped (stopClock) around
// the presses, so "within a second" never depends on how fast the test runs.
test.describe.configure({ mode: "parallel" });

const PAUSE_MS = 1_000; // SETTLE_PAUSE_MS and REPEAT_TAP_MS
const CHECK_MS = 15_000; // KeepGroupCurrent
const PHONE = { width: 375, height: 812 };

async function createGroup(page: Page, name: string, members: string[]) {
  await page.clock.install();
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: "USD" }).check();
  for (const member of members) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
}

/** `sharers` null: everyone. */
async function addExpense(
  page: Page,
  amount: string,
  payer: string,
  sharers: string[] | null = null,
) {
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (USD)").fill(amount);
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: payer, exact: true })
    .check();
  if (sharers) {
    const boxes = dialog.getByRole("group", { name: "Shared by" });
    for (const box of await boxes.getByRole("checkbox").all())
      await box.uncheck();
    for (const name of sharers)
      await boxes.getByRole("checkbox", { name, exact: true }).check();
  }
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
}

function lines(page: Page): Locator {
  return page
    .getByRole("list", { name: "Who pays whom" })
    .getByRole("listitem");
}

/** A line's button; `index` or the line's text. */
function mark(page: Page, line: number | string): Locator {
  const row =
    typeof line === "number"
      ? lines(page).nth(line)
      : lines(page).filter({ hasText: line });
  return row.getByRole("button");
}

/** Stops the page's time, more than a pause later: nothing is paused. */
async function stopClock(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 3 * PAUSE_MS);
}

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A real tap: unlike click(), it does not wait for the button to be live. */
async function tap(page: Page, at: { x: number; y: number }) {
  await page.mouse.click(at.x, at.y);
}

/** The words of the button at a point: what a tap there would hit. */
function buttonAt(page: Page, at: { x: number; y: number }) {
  return page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest("button")?.textContent ?? "",
    at,
  );
}

async function openAsFriend(browser: Browser, page: Page): Promise<Page> {
  const friend = await (await browser.newContext()).newPage();
  await friend.clock.install();
  await friend.goto(page.url());
  await waitForHydration(mark(friend, 0));
  return friend;
}

test.describe("phone", () => {
  test.use({ viewport: PHONE });

  test("a second tap at the same place never pays the line that moved there", async ({
    page,
  }) => {
    // splitEqually(400, 4): 1.00 each, so three lines of 1.00 to Aung.
    await createGroup(page, "E2E double tap", ["Aung", "Bo Bo", "Chit", "Daw"]);
    await addExpense(page, "4", "Aung");
    await expect(lines(page)).toHaveCount(3);
    await stopClock(page);
    const actions = countServerActions(page);

    const at = await centre(mark(page, 0));
    await tap(page, at);
    await expect(lines(page)).toHaveCount(2);
    expect(await buttonAt(page, at)).toContain("Mark paid");
    await expect(mark(page, 0)).toBeDisabled();
    await tap(page, at);
    await page.clock.runFor(PAUSE_MS);
    await expect(mark(page, 0)).toBeEnabled();
    await expect(lines(page)).toHaveCount(2);
    expect(actions.count).toBe(1);

    await tap(page, at);
    await expect(lines(page)).toHaveCount(1);
    expect(actions.count).toBe(2);
  });

  test("a double tap on a dialog's ✕ does not pay the line under it", async ({
    page,
  }) => {
    await createGroup(page, "E2E tap through", ["Aung", "Bo Bo", "Chit"]);
    await addExpense(page, "3", "Aung");
    await expect(lines(page)).toHaveCount(2);
    await stopClock(page);
    const actions = countServerActions(page);

    const dialog = await openDialog(
      page,
      addExpenseOpener(page),
      "Add expense",
    );
    // The sheet hangs from the bottom: a screen as tall as puts its ✕ on the
    // first line's button.
    const close = dialog.getByRole("button", { name: "Close" });
    const up = (await centre(mark(page, 0))).y - (await centre(close)).y;
    await page.setViewportSize({
      width: PHONE.width,
      height: Math.round(PHONE.height + up),
    });
    const at = await centre(close);
    await tap(page, at);
    await expect(dialog).toBeHidden();
    expect(await buttonAt(page, at)).toContain("Mark paid");
    await expect(mark(page, 0)).toBeEnabled();
    await tap(page, at);
    await page.clock.runFor(PAUSE_MS);
    await expect(lines(page)).toHaveCount(2);
    expect(actions.count).toBe(0);

    // A second later the same tap is a real one.
    await tap(page, at);
    await expect(lines(page)).toHaveCount(1);
    expect(actions.count).toBe(1);
  });

  test("a double tap on Mark paid does not press the Undo that appears there", async ({
    page,
  }) => {
    await createGroup(page, "E2E tap Undo", ["Aung", "Bo Bo", "Chit", "Daw"]);
    await addExpense(page, "4", "Aung");
    await expect(lines(page)).toHaveCount(3);
    await stopClock(page);
    const undo = toast(page).getByRole("button", { name: "Undo" });

    // Where Undo appears, then a screen as tall as puts it on the first line.
    await tap(page, await centre(mark(page, 0)));
    await expect(lines(page)).toHaveCount(2);
    await page.clock.runFor(200);
    const shown = await centre(undo);
    await page.mouse.move(0, 0);
    await page.clock.runFor(9_000);
    await expect(undo).toHaveCount(0);
    const at = { x: shown.x, y: (await centre(mark(page, 0))).y };
    await page.setViewportSize({
      width: PHONE.width,
      height: Math.round(PHONE.height + at.y - shown.y),
    });

    await tap(page, at);
    await expect(lines(page)).toHaveCount(1);
    await page.clock.runFor(200);
    expect(await buttonAt(page, at)).toBe("Undo");
    await tap(page, at);
    await page.clock.runFor(PAUSE_MS);
    await expect(undo).toBeVisible();
    await expect(lines(page)).toHaveCount(1);

    // A second later the same tap is a real one.
    await tap(page, at);
    await expect(lines(page)).toHaveCount(2);
    await page.clock.runFor(200);
    await expect(toast(page)).toHaveText("Payment undone");
  });
});

test("a friend's change that moves the lines pauses them for a second", async ({
  page,
  browser,
}) => {
  await createGroup(page, "E2E friend moves", ["Aung", "Bo Bo", "Chit"]);
  await addExpense(page, "3", "Aung");
  await expect(lines(page)).toHaveCount(2);
  const friend = await openAsFriend(browser, page);
  await stopClock(page);
  const actions = countServerActions(page);

  await markPaid(mark(friend, 0));
  await expect(lines(friend)).toHaveCount(1);
  await friend.context().close();
  await page.clock.runFor(CHECK_MS);
  await expect(lines(page)).toHaveCount(1);
  await expect(mark(page, 0)).toBeDisabled();
  await tap(page, await centre(mark(page, 0)));
  await page.clock.runFor(PAUSE_MS);
  await expect(mark(page, 0)).toBeEnabled();
  expect(actions.count).toBe(0);

  await tap(page, await centre(mark(page, 0)));
  await expect(page.getByText("Everyone is settled up")).toBeVisible();
  expect(actions.count).toBe(1);
});

test("a paid line goes and the others stay; the same line back after a new expense is a new payment", async ({
  page,
}) => {
  const names = ["Aung", "Bo Bo", "Chit", "Daw Mya", "Ei Ei"];
  await createGroup(page, "E2E same line", names);
  // Each expense is shared by one member, so splitEqually gives that member
  // the whole amount (n = 1, r = 0): no remainder, no id-order dependence.
  await addExpense(page, "8", "Ei Ei", ["Aung"]);
  await addExpense(page, "2", "Chit", ["Aung"]);
  await addExpense(page, "6", "Daw Mya", ["Bo Bo"]);
  await addExpense(page, "3", "Chit", ["Bo Bo"]);

  // Nets: Aung -10, Bo Bo -9, Chit +5, Daw Mya +6, Ei Ei +8. computeTransfers,
  // with a unique largest debtor and creditor at every step (so the result
  // does not depend on the random ids):
  // Aung->Ei Ei 8 (Aung -2), Bo Bo->Daw Mya 6 (Bo Bo -3), Bo Bo->Chit 3
  // (Chit +2), Aung->Chit 2.
  await expect(lines(page)).toContainText([
    "Aung pays Ei Ei 8.00 USD",
    "Bo Bo pays Daw Mya 6.00 USD",
    "Bo Bo pays Chit 3.00 USD",
    "Aung pays Chit 2.00 USD",
  ]);
  const payments = await openTab(page, "Payments");
  await stopClock(page);
  const actions = countServerActions(page);
  await tap(page, await centre(mark(page, 3)));

  // Only the paid line goes (transfersAfterPayments); a second tap, on the
  // line above, falls in the pause.
  await expect(lines(page)).toContainText([
    "Aung pays Ei Ei 8.00 USD",
    "Bo Bo pays Daw Mya 6.00 USD",
    "Bo Bo pays Chit 3.00 USD",
  ]);
  await expect(lines(page)).toHaveCount(3);
  await tap(page, await centre(mark(page, 2)));
  await page.clock.runFor(PAUSE_MS);
  await expect(mark(page, 2)).toBeEnabled();
  await expect(payments.getByRole("listitem")).toHaveCount(1);
  expect(actions.count).toBe(1);

  // Aung owes Chit another 2.00: the same line, with the same key, is back.
  // Its hidden lastPaymentId followed the refreshed page: a real second
  // payment of the same line is not refused as a repeat.
  await page.clock.resume();
  await addExpense(page, "2", "Chit", ["Aung"]);
  await expect(lines(page)).toHaveCount(4);
  await stopClock(page);
  await tap(page, await centre(mark(page, "Aung pays Chit 2.00 USD")));
  await expect(payments.getByRole("listitem")).toHaveCount(2);
});

test("the same line marked as paid on two devices is recorded once, and the second is told until dismissed", async ({
  page,
  browser,
}) => {
  await createGroup(page, "E2E two devices", ["Aung", "Bo Bo"]);
  await addExpense(page, "5", "Aung", ["Bo Bo"]);
  // Bo Bo's 5.00 share (n = 1, r = 0): one line, Bo Bo pays Aung 5.00.
  const stale = await openAsFriend(browser, page);
  await stopClock(stale); // so its own check does not refresh it
  await markPaid(mark(page, 0));
  await expect(page.getByText("Everyone is settled up")).toBeVisible();

  await markPaid(mark(stale, 0));
  // Refreshed: settled, not flipped to "Aung pays Bo Bo 5.00 USD".
  await expect(stale.getByText("Everyone is settled up")).toBeVisible();
  // Longer than any other toast, and a dialog opening does not take it.
  await stale.clock.runFor(9_000);
  const edit = await openDialog(
    stale,
    stale.getByRole("button", { name: "Edit group" }),
    "Edit group",
  );
  await expect(edit.locator("[data-toast-region]")).toHaveText(
    "Not saved: a payment between Bo Bo and Aung was already recorded or undone. Check Payments.",
  );
  await expect(edit.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await edit.getByRole("button", { name: "Dismiss" }).click();
  await expect(edit.locator("[data-toast-region]")).toHaveText("");
  await edit.getByRole("button", { name: "Close" }).click();

  await stale.clock.resume();
  await steppedBack(stale);
  await stale.reload();
  await expect(
    (await openTab(stale, "Payments")).getByRole("listitem"),
  ).toHaveCount(1);
  await stale.context().close();
});

test("a rejected payment: a red toast that stays, the line stays, and it can be pressed again after the pause", async ({
  page,
}) => {
  await createGroup(page, "E2E settle error", ["Aung", "Bo Bo"]);
  await addExpense(page, "5", "Aung", ["Bo Bo"]);
  await expect(lines(page)).toHaveCount(1);
  await stopClock(page);
  const actions = countServerActions(page);
  // The only settle error user input reaches needs a line above the amount
  // cap (docs/decisions.md, Known limitations (settle)), so force a server
  // rejection instead. A hidden input has no role, label or text, hence the
  // name selector.
  const setAmount = (value: string) =>
    lines(page)
      .locator('input[name="amount"]')
      .evaluate((input: HTMLInputElement, amount) => {
        input.value = amount;
      }, value);

  // The keyboard, so that only the pause can refuse the second press.
  await setAmount("0");
  const button = mark(page, 0);
  await button.press("Enter");
  await expect.poll(() => actions.count).toBe(1);
  await expect(button.getByText("Saving…")).toHaveCount(0);
  await expect(button).toBeDisabled();
  await expect(button).toBeFocused();
  await button.press("Enter");
  await page.clock.runFor(PAUSE_MS);
  await expect(button).toBeEnabled();
  expect(actions.count).toBe(1);

  await page.clock.runFor(9_000);
  await expect(toast(page)).toHaveText(
    "Error: Bo Bo pays Aung 5.00 USD. Amount must be more than 0",
  );
  await expect(lines(page)).toContainText(["Bo Bo pays Aung 5.00 USD"]);

  await setAmount("5.00");
  await button.press("Enter");
  await expect(page.getByText("Everyone is settled up")).toBeVisible();
  await page.clock.runFor(200);
  await expect(toast(page)).toContainText("Bo Bo paid Aung 5.00 USD");
});

test("no connection, on a line folded meanwhile: every line waits, then the toast says which payment failed", async ({
  page,
}) => {
  await createGroup(page, "E2E paid, no connection", [
    ..."Aung,Bo Bo,Chit,Daw Mya,Ei Ei,Hla".split(","),
  ]);
  // splitEqually(600, 6): 1.00 each, so five lines of 1.00 to Aung.
  await addExpense(page, "6", "Aung");
  await page.getByRole("button", { name: "Show all 5" }).click();
  await expect(lines(page)).toHaveCount(5);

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
  const button = mark(page, 4);
  const name = (await button.textContent())!.replace(/^.*Mark as paid/, "");
  const width = (await button.boundingBox())!.width;
  await markPaid(button);
  await expect.poll(() => held).toBe(1);
  await expect(button).toHaveAccessibleName(`Saving… ${name}`);
  expect((await button.boundingBox())!.width).toBe(width);
  for (const line of await lines(page).all())
    await expect(line.getByRole("button")).toBeDisabled();

  await page.getByRole("button", { name: "Show fewer" }).click();
  await expect(lines(page)).toHaveCount(3);
  release();
  await expect(toast(page)).toContainText(
    `Error: ${name}. Connection problem. Try again.`,
  );
  await page.unroute("**/groups/*");
  await page.getByRole("button", { name: "Show all 5" }).click();
  await markPaid(button);
  await expect(lines(page)).toHaveCount(4);
});

test("the toast names the payment and keeps its Undo for 8 s", async ({
  page,
}) => {
  await createGroup(page, "E2E paid toast", ["Aung", "Bo Bo"]);
  await addExpense(page, "5", "Aung", ["Bo Bo"]);
  await expect(lines(page)).toHaveCount(1);
  await stopClock(page);
  await markPaid(mark(page, 0));
  await expect(page.getByText("Everyone is settled up")).toBeVisible();
  await page.clock.runFor(100);
  await expect(toast(page)).toContainText("Bo Bo paid Aung 5.00 USD");
  await page.clock.runFor(7_500);
  await expect(toast(page).getByRole("button", { name: "Undo" })).toBeVisible();
  await page.clock.runFor(1_000);
  await expect(toast(page)).toHaveText("");
});

test("keyboard: when the pressed line goes, the focus moves to the card's heading", async ({
  page,
}) => {
  await createGroup(page, "E2E paid focus", ["Aung", "Bo Bo", "Chit"]);
  await addExpense(page, "3", "Aung");
  await expect(lines(page)).toHaveCount(2);
  await markPaid(mark(page, 0));
  await expect(
    page.getByRole("heading", { name: "1 payment settles everything" }),
  ).toBeFocused();
  await markPaid(mark(page, 0));
  await expect(
    page.getByRole("heading", { name: "Everyone is settled up" }),
  ).toBeFocused();
});
