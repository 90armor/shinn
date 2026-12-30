import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  countServerActions,
  memberRowButton,
  openDialog,
  openMember,
  openTab,
  steppedBack,
  toast,
  waitForHydration,
} from "./helpers";

// "Who are you?" over the who-pays-whom card: the answer lives in this
// browser only, so the taps, the reload and the focus can only be seen here.
// The words for each balance are unit-tested (youLine, YouCardView).
test.describe.configure({ mode: "parallel" });

/** A USD group with one expense paid by the first member, split equally. */
async function createGroup(
  page: Page,
  name: string,
  members: string[],
  amount: string,
) {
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
  // Get started: nobody owes anything yet, so nobody is asked.
  await expect(ask(page)).toHaveCount(0);
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (USD)").fill(amount);
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: members[0], exact: true })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
}

function ask(page: Page): Locator {
  return page.getByRole("region", { name: "Who are you?" });
}

function nameButton(page: Page, name: string): Locator {
  return ask(page).getByRole("button", { name, exact: true });
}

/** The words of the button at a point: what a tap there would hit. */
function buttonAt(page: Page, at: { x: number; y: number }) {
  return page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest("button")?.textContent ?? "",
    at,
  );
}

/** The same for a button that is an icon alone: its label. */
function labelAt(page: Page, at: { x: number; y: number }) {
  return page.evaluate(
    ({ x, y }) =>
      document
        .elementFromPoint(x, y)
        ?.closest("button")
        ?.getAttribute("aria-label"),
    at,
  );
}

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("one tap on a name shows what you owe, and this browser remembers", async ({
  page,
}) => {
  await createGroup(page, "E2E who are you", ["Aung", "Su", "May"], "30");
  const actions = countServerActions(page);

  // splitEqually(3000, 3): 10.00 each; Aung paid, so Su owes 10.00.
  const owe = page.getByRole("button", { name: "You owe 10.00 USD Pay Aung" });
  await nameButton(page, "Su").press("Enter");
  await expect(owe).toBeFocused();
  await expect(ask(page)).toHaveCount(0);
  // Never told to the server (a reload asks it for the groups' dates).
  expect(actions.count).toBe(0);
  await page.reload();
  await waitForHydration(owe);

  // Why, then "Not you?": the names are back, and Aung gets back the rest.
  const detail = page.getByRole("dialog", { name: "Su (you)", exact: true });
  await owe.press("Enter");
  await expect(detail.getByText("How it adds up")).toBeVisible();
  await detail.getByRole("button", { name: "Not you?" }).press("Enter");
  await expect(detail).toBeHidden();
  await expect(nameButton(page, "Aung")).toBeFocused();
  await nameButton(page, "Aung").press("Enter");
  await expect(
    page.getByRole("button", {
      name: /^You get back 20\.00 USD From (Su and May|May and Su)$/, // equal debts: any order
    }),
  ).toBeVisible();
});

test("Home says what you owe, only in a group where you said who you are", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await createGroup(page, "E2E home owe", ["Aung", "Su", "May"], "30");
  const row = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: "E2E home owe" });
  const goHome = () =>
    page.getByRole("link", { name: "Groups", exact: true }).click();
  await goHome();
  await expect(row).toContainText("2 to settle");

  await row.getByRole("link").click();
  await nameButton(page, "Su").click();
  await expect(page.getByRole("button", { name: /^You owe/ })).toBeVisible();
  const sent: string[] = [];
  page.on("request", (request) => sent.push(request.postData() ?? ""));
  await goHome();
  await expect(row).toContainText("You owe 10.00 USD");
  await expect(row).not.toContainText("to settle");

  // The answer stays here: the overview asks by group id alone.
  const me = await page.evaluate(
    () => JSON.parse(localStorage.getItem("shinn.recentGroups") ?? "[]")[0].me,
  );
  expect(me).toMatch(/^[0-9a-f-]{36}$/);
  expect(sent.filter((body) => body !== "").length).toBeGreaterThan(0);
  expect(sent.join()).not.toContain(me);

  // Taken back, the row counts the group's payments again.
  await row.getByRole("link").click();
  await page.getByRole("button", { name: /^You owe/ }).click();
  await page
    .getByRole("dialog", { name: "Su (you)", exact: true })
    .getByRole("button", { name: "Not you?" })
    .click();
  await expect(ask(page)).toBeVisible();
  await steppedBack(page);
  await goHome();
  await expect(row).toContainText("2 to settle");
});

test("a ten-digit amount fits its Home row at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await createGroup(page, "E2E big", ["Aung", "Su"], "9999999998");
  await nameButton(page, "Aung").click();
  await page.getByRole("link", { name: "Groups", exact: true }).click();
  const row = page.getByRole("main").getByRole("listitem");
  const pill = row.getByText(/^You get back 4,999,999,999\.00 USD$/);
  await expect(pill).toBeVisible();
  const [inner, outer] = [
    (await pill.boundingBox())!,
    (await row.boundingBox())!,
  ];
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width - 16);
});

test("Hide takes the question away, and This is me in Members brings it back", async ({
  page,
}) => {
  await createGroup(page, "E2E hide me", ["Aung", "Su"], "20");
  await ask(page).getByRole("button", { name: "Hide" }).press("Enter");
  await expect(ask(page)).toHaveCount(0);
  await expect(toast(page)).toContainText(
    "Hidden. Pick your name in Members any time.",
  );
  await expect(
    page.getByRole("heading", { name: "1 payment settles everything" }),
  ).toBeFocused();
  await page.reload();

  // splitEqually(2000, 2): Su owes Aung 10.00.
  const owe = page.getByRole("button", { name: "You owe 10.00 USD Pay Aung" });
  const members = await openTab(page, "Members");
  const dialog = await openMember(page, members, "Su");
  await expect(ask(page)).toHaveCount(0);
  await dialog.getByRole("button", { name: "This is me" }).press("Enter");
  const you = page.getByRole("dialog", { name: "Su (you)", exact: true });
  await expect(you.getByRole("button", { name: "Not me" })).toBeFocused();
  await you.getByRole("button", { name: "Close" }).click();
  await expect(owe).toBeVisible();

  await openMember(page, members, "Su");
  await you.getByRole("button", { name: "Not me" }).press("Enter");
  await page
    .getByRole("dialog", { name: "Su", exact: true })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(ask(page)).toBeVisible();
});

test("Paid by starts on the chosen person, and a picked payer or a draft is kept", async ({
  page,
}) => {
  await createGroup(page, "E2E paid by me", ["Aung", "Su", "May"], "30");
  const add = page.getByRole("dialog", { name: "Add expense" });
  const paidBy = add.getByRole("radiogroup", { name: "Paid by" });
  const payer = (name: string) =>
    paidBy.getByRole("radio", { name, exact: true });
  const amount = add.getByLabel("Amount (USD)");
  const close = add.getByRole("button", { name: "Close" });

  // Not answered yet: nobody. The amount typed now stays once Su answers.
  await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(paidBy.getByRole("radio", { checked: true })).toHaveCount(0);
  await amount.fill("12");
  await close.click();
  await nameButton(page, "Su").click();
  await addExpenseOpener(page).click();
  await expect(payer("Su")).toBeChecked();
  await expect(amount).toHaveValue("12");

  // Known from the start after a reload, and again after a save.
  await close.click();
  await steppedBack(page);
  await page.reload();
  await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(payer("Su")).toBeChecked();
  await amount.fill("6");
  await payer("May").check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
  await expect(page.getByText("36.00 spent")).toBeVisible();
  await addExpenseOpener(page).click();
  await expect(payer("Su")).toBeChecked();

  // A picked payer stays when the answer changes; an untouched one follows.
  const answer = async (name: string) => {
    await page.getByRole("button", { name: /^You (owe|get back)/ }).click();
    await page.getByRole("button", { name: "Not you?" }).click();
    await nameButton(page, name).click();
  };
  await payer("May").check();
  await close.click();
  await answer("Aung");
  await addExpenseOpener(page).click();
  await expect(payer("May")).toBeChecked();
  await amount.fill("3");
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
  await addExpenseOpener(page).click();
  await expect(payer("Aung")).toBeChecked();

  // A tap on the preset itself is a pick.
  await payer("Aung").click();
  await close.click();
  await answer("Su");
  await addExpenseOpener(page).click();
  await expect(payer("Aung")).toBeChecked();
});

test("an answer taken back in another tab closes the open detail for good", async ({
  page,
}) => {
  await createGroup(page, "E2E two tabs", ["Aung", "Su"], "20");
  await nameButton(page, "Su").press("Enter");
  // splitEqually(2000, 2): Su owes Aung 10.00.
  const owe = "You owe 10.00 USD Pay Aung";
  await page.getByRole("button", { name: owe }).press("Enter");
  const detail = page.getByRole("dialog", { name: "Su (you)", exact: true });
  await expect(detail).toBeVisible();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForHydration(other.getByRole("button", { name: owe }));
  await other.getByRole("button", { name: owe }).press("Enter");
  await other.getByRole("button", { name: "Not you?" }).press("Enter");

  await expect(ask(page)).toBeVisible();
  await nameButton(page, "Su").press("Enter");
  await expect(page.getByRole("button", { name: owe })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  /** Stops the time, past any pause from the expense: only a double tap counts. */
  async function stopClock(page: Page) {
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 3_000);
  }

  test("a double tap on a name does not open the You owe card that comes there", async ({
    page,
  }) => {
    await page.clock.install();
    // splitEqually(300, 3): 1.00 each.
    await createGroup(page, "E2E tap a name", ["Aung", "Bo", "Chit"], "3");
    await stopClock(page);

    const owe = page.getByRole("button", { name: "You owe 1.00 USD Pay Aung" });
    const name = (await nameButton(page, "Bo").boundingBox())!;
    const at = { x: name.x + name.width / 2, y: name.y + 4 };
    await page.mouse.click(at.x, at.y);
    await expect(owe).toBeVisible();
    expect(await buttonAt(page, at)).toContain("You owe");
    await page.mouse.click(at.x, at.y);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // A second later the same tap is a real one.
    await page.clock.runFor(1_000);
    await page.mouse.click(at.x, at.y);
    await expect(
      page.getByRole("dialog", { name: "Bo (you)", exact: true }),
    ).toBeVisible();
  });

  test("a double tap on a name does not pay the line that comes there", async ({
    page,
  }) => {
    await page.clock.install();
    // Long names, one to a line, so the opened list reaches down and right to
    // where the first line's button is once a name is chosen.
    const names = Array.from(
      { length: 12 },
      (_, i) =>
        `Member with quite a long name ${String(i + 1).padStart(2, "0")}`,
    );
    // splitEqually(1200, 12): 1.00 each, so 11 lines.
    await createGroup(page, "E2E tap to pay", names, "12");
    await expect(ask(page).getByRole("button")).toHaveCount(8); // 6, Show all, Hide
    // A double tap on Show all does not pick the name that comes there.
    await stopClock(page);
    const all = ask(page).getByRole("button", { name: "Show all 12" });
    const allAt = await centre(all);
    await page.mouse.click(allAt.x, allAt.y);
    await expect(nameButton(page, names[6])).toBeFocused();
    expect(await buttonAt(page, allAt)).toBe(names[6]);
    await page.mouse.click(allAt.x, allAt.y);
    await expect(nameButton(page, names[11])).toBeVisible();
    await page.clock.resume();
    const heading = page.getByRole("heading", {
      name: "11 payments settle everything",
    });
    const mark = page
      .getByRole("list", { name: "Who pays whom" })
      .getByRole("listitem")
      .first()
      .getByRole("button");
    const owe = page.getByRole("button", { name: /^You owe 1\.00 USD/ });

    // Where the button will be, with the keyboard; then the names again.
    await nameButton(page, names[1]).press("Enter");
    await expect(owe).toBeVisible();
    const box = (await mark.boundingBox())!;
    const at = { x: box.x + 12, y: box.y + box.height / 2 };
    await owe.press("Enter");
    await page.getByRole("button", { name: "Not you?" }).press("Enter");
    await expect(ask(page)).toBeVisible();
    await stopClock(page);
    const actions = countServerActions(page);

    expect(names).toContain(await buttonAt(page, at));
    await page.mouse.click(at.x, at.y);
    await expect(ask(page)).toHaveCount(0);
    expect(await buttonAt(page, at)).toContain("Mark paid");
    await page.mouse.click(at.x, at.y);
    await page.clock.runFor(1_000);
    await expect(heading).toBeVisible();
    expect(actions.count).toBe(0);
  });

  test("a double tap on a dialog's ✕ does not hide the question under it", async ({
    page,
  }) => {
    await page.clock.install();
    await createGroup(page, "E2E tap a cross", ["Aung", "Su"], "20");
    await stopClock(page);
    const hide = ask(page).getByRole("button", { name: "Hide" });
    const dialog = await openDialog(
      page,
      addExpenseOpener(page),
      "Add expense",
    );
    // The sheet hangs from the bottom: a screen as tall as puts its ✕ on Hide.
    const close = dialog.getByRole("button", { name: "Close" });
    const up = (await centre(hide)).y - (await centre(close)).y;
    await page.setViewportSize({ width: 375, height: Math.round(812 + up) });
    const at = await centre(close);
    await page.mouse.click(at.x, at.y);
    await expect(dialog).toBeHidden();
    expect(await labelAt(page, at)).toBe("Hide");
    await page.mouse.click(at.x, at.y);
    await expect(ask(page)).toBeVisible();

    // A second later the same tap is a real one.
    await page.clock.runFor(1_000);
    await page.mouse.click(at.x, at.y);
    await expect(ask(page)).toHaveCount(0);
  });

  test("sideways: a double tap on the You owe card does not press Not you?", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 568, height: 320 });
    // splitEqually(2000, 2): Su owes Aung 10.00.
    await createGroup(page, "E2E tap sideways", ["Aung", "Su"], "20");
    await nameButton(page, "Su").press("Enter");
    const owe = page.getByRole("button", { name: /^You owe 10\.00 USD/ });
    await expect(owe).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const card = (await owe.boundingBox())!;
    await stopClock(page);

    // The dialog's button comes right under the card: a fingertip away.
    const first = { x: card.x + card.width / 2, y: card.y + card.height - 12 };
    const second = { x: first.x, y: first.y + 28 };
    await page.mouse.click(first.x, first.y);
    await expect(page.getByRole("dialog", { name: "Su (you)" })).toBeVisible();
    expect(await buttonAt(page, second)).toBe("Not you?");
    await page.mouse.click(second.x, second.y);
    await expect(page.getByRole("dialog", { name: "Su (you)" })).toBeVisible();

    // A second later the same tap is a real one.
    await page.clock.runFor(1_000);
    await page.mouse.click(second.x, second.y);
    await expect(ask(page)).toBeVisible();
  });

  test("a double tap on a Members row does not press the This is me that comes there", async ({
    page,
  }) => {
    await page.clock.install();
    const names = "Aung Bo Chit Daw Ei Hla Ko Lin Min Nay Su Yoon".split(" ");
    // splitEqually(1200, 12): 1.00 each.
    await createGroup(page, "E2E tap a row", names, "12");
    const members = await openTab(page, "Members");
    const me = page.getByRole("button", { name: "This is me" });

    // Where This is me comes, then the page is moved so that a row is there.
    const seen = await openMember(page, members, "Ko");
    const at = await centre(me);
    await seen.getByRole("button", { name: "Close" }).press("Enter");
    await expect(seen).toBeHidden();
    await steppedBack(page); // it would scroll the page back
    const row = await centre(memberRowButton(members, "Ko"));
    await page.evaluate((by) => window.scrollBy(0, by), row.y - at.y);
    await stopClock(page);

    expect(await buttonAt(page, at)).toContain("Ko");
    await page.mouse.click(at.x, at.y);
    await expect(me).toBeVisible();
    expect(await buttonAt(page, at)).toBe("This is me");
    await page.mouse.click(at.x, at.y);
    await expect(me).toBeVisible();
    await expect(page.getByRole("button", { name: "Not me" })).toHaveCount(0);

    // A second later the same tap is a real one.
    await page.clock.runFor(1_000);
    await page.mouse.click(at.x, at.y);
    await expect(page.getByRole("button", { name: "Not me" })).toBeVisible();
  });
});
