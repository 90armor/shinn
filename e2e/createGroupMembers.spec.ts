import { expect, test } from "@playwright/test";
import {
  failActions,
  isServerAction,
  openDialog,
  memberRowButton,
  openRemoveMember,
  openTab,
  CONNECTION_FAILED,
  waitForHydration,
} from "./helpers";

test("create a group with members typed as chips", async ({ page }) => {
  await page.goto("/groups/new");
  await expect(
    page.getByRole("heading", { level: 1, name: "New group" }),
  ).toBeVisible();
  const box = page.getByLabel("Who's in it?", { exact: true });
  // Enter before hydration would send the form instead of adding a chip.
  await waitForHydration(box);

  await page.getByLabel("Group name").fill("Office lunch");
  await page.getByRole("radio", { name: "KHR" }).check();

  // Enter adds a chip and does not send the form.
  for (const name of ["Aung", "Su", "Hla"]) {
    await box.fill(name);
    await box.press("Enter");
  }
  await expect(page).toHaveURL(/\/groups\/new$/);
  const added = page.getByRole("list", { name: "Added names" });
  await expect(added.getByRole("listitem")).toHaveText(["Aung", "Su", "Hla"]);
  await expect(box).toHaveValue("");

  // The same name again (other case, spaces) is refused with a note.
  await box.fill("  aung ");
  await box.press("Enter");
  await expect(page.getByText("“aung” is already added")).toBeVisible();
  await expect(added.getByRole("listitem")).toHaveCount(3);

  // × removes a chip; Backspace in the empty box removes the last one.
  await page.getByRole("button", { name: "Remove Su" }).click();
  await expect(box).toBeFocused();
  await box.fill("");
  await box.press("Backspace");
  await expect(added.getByRole("listitem")).toHaveText(["Aung"]);

  // A name still in the box when the form is sent is added too.
  await box.fill("Min Min");
  await page.getByRole("button", { name: "Create group" }).click();

  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Office lunch" }),
  ).toBeVisible();
  const members = await openTab(page, "Members");
  await expect(members.getByRole("listitem")).toHaveCount(2);
  await expect(members.getByText("Aung", { exact: true })).toBeVisible();
  await expect(members.getByText("Min Min", { exact: true })).toBeVisible();
  const activity = await openTab(page, "Activity");
  await expect(activity.getByText(/Added member/)).toHaveText([
    "Added member Min Min",
    "Added member Aung",
  ]);
});

test("a failed create keeps the chips and the typed name", async ({ page }) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await box.fill("Aung");
  await box.press("Enter");
  await box.fill("Su");

  // No group name: the server refuses.
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText("Error: Name is required")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Added names" }).getByRole("listitem"),
  ).toHaveText(["Aung"]);
  await expect(box).toHaveValue("Su");
});

test("a name error goes once the name is changed, and comes back on the next failed submit", async ({
  page,
}) => {
  await page.goto("/groups/new");
  const name = page.getByLabel("Group name");
  await waitForHydration(page.getByLabel("Who's in it?", { exact: true }));
  const create = page.getByRole("button", { name: "Create group" });
  const error = page.getByText("Error: Name is required");

  await create.click();
  await expect(error).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await name.fill("T");
  await expect(error).toHaveCount(0);
  await expect(name).not.toHaveAttribute("aria-invalid");

  await name.fill("");
  await create.click();
  await expect(error).toBeVisible();
});

test("Add beside a typed name makes it a chip and keeps the box focused", async ({
  page,
}) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  const add = page.getByRole("button", { name: /^Add / });
  const chips = page
    .getByRole("list", { name: "Added names" })
    .getByRole("listitem");

  // Nothing to add yet: no button, also with only spaces.
  await expect(add).toHaveCount(0);
  await box.fill("  ");
  await expect(add).toHaveCount(0);

  await box.fill("အောင်");
  await expect(add).toHaveAccessibleName("Add အောင်");
  await add.click();
  await expect(chips).toHaveText(["အောင်"]);
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  await expect(add).toHaveCount(0);

  // The next name can be typed at once. The same name twice is refused as
  // with Enter, and stays in the box.
  await page.keyboard.type("Su");
  await add.click();
  await expect(chips).toHaveText(["အောင်", "Su"]);
  await page.keyboard.type("su");
  await add.click();
  await expect(chips).toHaveCount(2);
  await expect(box).toHaveValue("su");
});

test("Create group with no connection keeps everything typed, and a retry creates it", async ({
  page,
}) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E no connection, new");
  // Not the default currency, which would show without any state.
  await page.getByRole("radio", { name: "USD" }).check();
  await box.fill("Aung");
  await box.press("Enter");
  await box.fill("Su");

  const reconnect = await failActions(page);
  const create = page.getByRole("button", { name: "Create group" });
  await create.click();
  await expect(page.getByText(CONNECTION_FAILED)).toBeVisible();
  await expect(page.getByLabel("Group name")).toHaveValue(
    "E2E no connection, new",
  );
  await expect(page.getByRole("radio", { name: "USD" })).toBeChecked();
  await expect(
    page.getByRole("list", { name: "Added names" }).getByRole("listitem"),
  ).toHaveText(["Aung"]);
  await expect(box).toHaveValue("Su");

  await reconnect();
  await create.click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  const members = await openTab(page, "Members");
  await expect(members.getByRole("listitem")).toHaveCount(2);
});

test("phone: a failed Create group scrolls to its error", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E far error");
  for (let i = 1; i <= 14; i += 1) {
    await box.fill(`Friend ${i}`);
    await box.press("Enter");
  }
  await failActions(page);
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText(CONNECTION_FAILED)).toBeInViewport({ ratio: 1 });
});

test("phone: coming back to a failed Create group does not scroll to the old error", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E old error");
  // One name too long: the error is under the names, far down the page.
  for (const name of [...Array(14).keys(), "x".repeat(41)]) {
    await box.fill(`${name}`);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  const error = page.getByText(/^Error: /);
  await expect(error).toBeInViewport({ ratio: 1 });

  const heading = page.getByRole("heading", { level: 1, name: "New group" });
  await expect(heading).not.toBeInViewport();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(heading).toBeHidden();
  await page.getByRole("link", { name: "Create a group" }).click();
  // The kept page, with its error, from the top like any page a link opens.
  await expect(error).toBeAttached();
  await expect(heading).toBeInViewport();
});

test("Create group works without JavaScript", async ({ browser }) => {
  // The server render must keep a plain form POST: it is also what a click
  // before the scripts have loaded sends.
  const noScript = await browser.newContext({ javaScriptEnabled: false });
  const normal = await browser.newContext();
  try {
    const page = await noScript.newPage();
    await page.goto("/groups/new");
    await page.getByLabel("Group name").fill("E2E no JavaScript");
    await page.getByRole("radio", { name: "USD" }).check();
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);

    // Without JavaScript the group stays behind its skeleton, so it is read
    // in a normal page.
    const reader = await normal.newPage();
    await reader.goto(page.url());
    await expect(
      reader.getByRole("heading", { name: "E2E no JavaScript" }),
    ).toBeVisible();
    await expect(reader.getByText(/^USD · /)).toBeVisible();
  } finally {
    await noScript.close();
    await normal.close();
  }
});

test("chips on several lines: the tap areas of each ×, the text box and Add never overlap, on a phone and on desktop", async ({
  page,
}) => {
  for (const viewport of [
    { width: 320, height: 700 },
    { width: 375, height: 812 },
    { width: 1280, height: 860 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/groups/new");
    const box = page.getByLabel("Who's in it?", { exact: true });
    await waitForHydration(box);
    // How far Create group is below the name field: grows with the box.
    const formHeight = async () =>
      (await page.getByRole("button", { name: "Create group" }).boundingBox())!
        .y - (await page.getByLabel("Group name").boundingBox())!.y;
    for (const name of [
      "Aung",
      "Su",
      "Phyo Wai",
      "Min",
      "Thandar",
      "Ko Ko",
      "Ellie",
      "Zaw",
      "Hnin Wai",
      "Kyaw",
      "Mya",
      "Nilar",
      "Tun Tun",
      "Yadanar",
    ]) {
      const before = await formHeight();
      await box.fill(name);
      // Add shows now, and moved nothing, however full the last line is.
      await expect(page.getByRole("button", { name: /^Add / })).toBeVisible();
      expect(await formHeight(), `${viewport.width}px, ${name}`).toBe(before);
      await box.press("Enter");
    }
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(
      14,
    );

    // A name still being typed, so Add shows too.
    await box.fill("Zin");
    await expect(
      page.getByRole("button", { name: "Add Zin", exact: true }),
    ).toBeVisible();

    // Every point of each button's hit area (× and Add, grown by their
    // before: layer, read from the page) and of the text box must hit that
    // element.
    const misses = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>(
        'input[placeholder="Add a name"]',
      )!;
      const targets: [Element, DOMRect][] = [
        ...document.querySelectorAll(
          'button[aria-label^="Remove "], button[aria-label^="Add "]',
        ),
      ].map((button) => {
        const r = button.getBoundingClientRect();
        const before = getComputedStyle(button, "::before");
        const top = parseFloat(before.top);
        const left = parseFloat(before.left);
        const bottom = parseFloat(before.bottom);
        const right = parseFloat(before.right);
        return [
          button,
          new DOMRect(
            r.x + left,
            r.y + top,
            r.width - left - right,
            r.height - top - bottom,
          ),
        ];
      });
      targets.push([input, input.getBoundingClientRect()]);
      const found: string[] = [];
      for (const [el, area] of targets) {
        for (let x = area.left + 1; x < area.right; x += 2) {
          for (let y = area.top + 1; y < area.bottom; y += 2) {
            const hitControl = document
              .elementFromPoint(x, y)
              ?.closest(
                'button[aria-label^="Remove "], button[aria-label^="Add "], input[placeholder="Add a name"]',
              );
            if (hitControl && hitControl !== el) {
              found.push(
                `${el.getAttribute("aria-label") ?? "text box"} → ${hitControl.getAttribute("aria-label") ?? "text box"}`,
              );
            }
          }
        }
      }
      return [...new Set(found)];
    });
    expect(misses, `${viewport.width}px`).toEqual([]);
  }
});

test("Get started on a new group: Members tab open under the card, then the first expense brings the who-pays-whom card and the Expenses tab", async ({
  page,
}) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E get started");
  await page.getByRole("radio", { name: "USD" }).check();
  for (const name of ["Aung", "Bo Bo", "Su"]) {
    await box.fill(name);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);

  await expect(page.getByText("USD · 3 members")).toBeVisible();
  const card = page.getByRole("region", { name: "Get started" });
  await expect(card).toBeVisible();
  await expect(card.getByRole("button")).toHaveText(["Add expense"]);
  await expect(page.getByRole("region", { name: "Who pays whom" })).toHaveCount(
    0,
  );
  // The page's only Add expense is the card's (none in the Expenses tab).
  await expect(
    page.getByRole("button", { name: "Add expense", exact: true }),
  ).toHaveCount(1);

  // Members is the open tab: rename and remove work before any expense.
  await expect(page.getByRole("tab", { name: "Members" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const members = page.getByRole("tabpanel", { name: "Members" });
  const renameDialog = await openDialog(
    page,
    memberRowButton(members, "Bo Bo"),
    "Edit member",
  );
  await renameDialog.getByLabel("Member name").fill("Chit");
  await renameDialog.getByRole("button", { name: "Save" }).click();
  await expect(renameDialog).toBeHidden();
  await expect(members.getByText("Chit", { exact: true })).toBeVisible();
  const removeDialog = await openRemoveMember(page, members, "Su");
  await removeDialog.getByRole("button", { name: "Remove member" }).click();
  await expect(removeDialog).toBeHidden();
  await expect(members.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("tab", { name: "Members" })).toHaveText(
    "Members2",
  );

  // The first expense from the card: 10.00 USD paid by Aung, shared by both.
  const expenseDialog = await openDialog(
    page,
    card.getByRole("button", { name: "Add expense" }),
    "Add expense",
  );
  await expenseDialog.getByLabel("Amount (USD)").fill("10");
  await expenseDialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await expenseDialog.getByRole("button", { name: "Add expense" }).click();

  // splitEqually(1000, 2) = 500 each: Chit pays Aung 5.00 USD.
  await expect(card).toHaveCount(0);
  const hero = page.getByRole("region", { name: "Who pays whom" });
  await expect(
    hero.getByRole("heading", { name: "1 payment settles everything" }),
  ).toBeVisible();
  await expect(
    hero.getByRole("button", {
      name: "Mark as paid: Chit pays Aung 5.00 USD",
      exact: true,
    }),
  ).toBeVisible();
  // The tabs start over on Expenses, showing the new expense.
  await expect(page.getByRole("tab", { name: "Expenses" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("tabpanel", { name: "Expenses" }).getByRole("listitem"),
  ).toHaveCount(1);
});

test("group tabs: arrow keys move between tabs, and the open tab stays open after Mark as paid", async ({
  page,
}) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E tabs");
  await page.getByRole("radio", { name: "USD" }).check();
  for (const name of ["Aung", "Bo Bo"]) {
    await box.fill(name);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);

  const expenseDialog = await openDialog(
    page,
    page.getByRole("button", { name: "Add expense", exact: true }),
    "Add expense",
  );
  await expenseDialog.getByLabel("Amount (USD)").fill("10");
  await expenseDialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await expenseDialog.getByRole("button", { name: "Add expense" }).click();
  await expect(expenseDialog).toBeHidden();

  // Keyboard: → opens the next tab and moves focus to it, wrapping at the end.
  const tab = (name: string) => page.getByRole("tab", { name });
  await waitForHydration(tab("Expenses"));
  await tab("Expenses").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab("Members")).toBeFocused();
  await expect(tab("Members")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Members" })).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "Expenses" })).toBeHidden();
  await page.keyboard.press("End");
  await expect(tab("Activity")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(tab("Expenses")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(tab("Expenses")).toBeFocused();
  await expect(tab("Expenses")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(tab("Activity")).toHaveAttribute("aria-selected", "true");

  // splitEqually(1000, 2) = 500 each: Bo Bo pays Aung 5.00 USD.
  // Mark as paid refreshes the page; Activity stays the open tab and shows it.
  const settleDialog = await openDialog(
    page,
    page
      .getByRole("region", { name: "Who pays whom" })
      .getByRole("button", { name: "Mark as paid: Bo Bo pays Aung 5.00 USD" }),
    "Mark as paid?",
  );
  await settleDialog
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect(settleDialog).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Everyone is settled up" }),
  ).toBeVisible();
  await expect(tab("Activity")).toHaveAttribute("aria-selected", "true");
  await expect(
    page
      .getByRole("tabpanel", { name: "Activity" })
      .getByText("Recorded a payment: Bo Bo paid Aung 5.00 USD"),
  ).toBeVisible();
});

test("group tabs: an error that comes back after a tab switch opens its Modal's tab again", async ({
  page,
}) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E tab late error");
  await page.getByRole("radio", { name: "USD" }).check();
  await box.fill("Aung");
  await box.press("Enter");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);

  // Holds the Server Action's POST until release() (a gate, no sleep).
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route(/\/groups\/[0-9a-f-]{36}/, async (route) => {
    if (isServerAction(route.request())) {
      held += 1;
      await gate;
    }
    await route.fallback();
  });

  // A duplicate name (CONFLICT) sent from the Members tab, then Esc and a
  // switch to Activity while the action is pending.
  const members = await openTab(page, "Members");
  const dialog = await openDialog(
    page,
    members.getByRole("button", { name: "Add member" }),
    "Add member",
  );
  await dialog.getByLabel("Member name").fill("aung");
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect.poll(() => held).toBe(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await openTab(page, "Activity");

  // The error reopens the Modal; its tab opens with it, so it is drawn and
  // the page is not left inert behind an invisible dialog.
  release();
  await expect(page.getByRole("tab", { name: "Members" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toBeVisible();
});
