import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  openTab,
  toast,
  waitForHydration,
} from "./helpers";

// PR G: a toast for every save, the ✕ on dialogs and the Menu drawer, the ☰
// phone Menu and the 404 page's two buttons.
test.describe.configure({ mode: "parallel" });

async function groupOfTwo(page: Page, name: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: "MMK" }).check();
  for (const member of ["Aung", "Bo Bo"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
}

test("saves show a toast at the bottom; Payment marked can be undone from it", async ({
  page,
}) => {
  await groupOfTwo(page, "E2E toasts");

  // Add expense: the sheet closes and "Expense added" shows, then goes.
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("6000");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
  await expect(toast(page)).toHaveText("Expense added");
  const box = await toast(page).locator("div").boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y + box!.height).toBeGreaterThan(viewport.height - 40);
  // Centred on the main column, not the window: the sidebar is left of it.
  const sidebar = await page.locator("aside").first().boundingBox();
  const mainCentre = (sidebar!.x + sidebar!.width + viewport.width) / 2;
  expect(Math.abs(box!.x + box!.width / 2 - mainCentre)).toBeLessThan(2);
  // One line, not taller than its ✕ and edges need.
  expect(box!.height).toBeLessThanOrEqual(56);
  await expect(toast(page)).toHaveText("", { timeout: 5_000 });

  // Mark as paid: "Payment marked" with Undo; Undo removes the payment.
  const lines = page
    .getByRole("region", { name: "Who pays whom" })
    .getByRole("list", { name: "Who pays whom" });
  const settle = await openDialog(
    page,
    lines.getByRole("button", { name: /^Mark as paid Bo Bo pays Aung/ }),
    "Mark as paid?",
  );
  await settle
    .getByRole("button", { name: "Mark as paid", exact: true })
    .click();
  await expect(settle).toBeHidden();
  await expect(lines).toHaveCount(0);
  await expect(toast(page)).toContainText("Payment marked");
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toHaveText("Payment undone");
  await expect(lines.getByRole("listitem")).toHaveCount(1);
  const payments = await openTab(page, "Payments");
  await expect(payments).toContainText("No payments recorded yet.");

  // A rename: the toast follows the save in the Settings dialog.
  const settings = await openDialog(
    page,
    page.getByRole("button", { name: "Edit group" }),
    "Edit group",
  );
  await settings.getByLabel("Group name").fill("E2E toasts renamed");
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(settings).toBeHidden();
  await expect(toast(page)).toHaveText("Group renamed");
});

test("a toast shows above an open dialog, inside it, so it is not inert", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await groupOfTwo(page, "E2E toast in dialog");
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("2000");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();

  const share = await openDialog(
    page,
    page.getByRole("button", { name: "Share summary" }),
    "Share summary",
  );
  await share.getByRole("button", { name: "Copy text" }).click();
  await expect(share.locator("[data-toast-region]")).toHaveText(
    "Summary copied",
  );
  // Closing a dialog keeps it. Under 4 s, when it leaves by itself.
  await share.getByRole("button", { name: "Close" }).click();
  await expect(share).toBeHidden();
  await expect(page.getByText("Summary copied")).toBeVisible({
    timeout: 1_000,
  });
});

test("a hovered toast that a dialog takes away does not leave the next one stuck", async ({
  page,
}) => {
  await groupOfTwo(page, "E2E toast hovered");
  const addMember = async (name: string) => {
    const add = page.getByRole("dialog", { name: "Add member" });
    await add.getByLabel("Name").fill(name);
    await add.getByRole("button", { name: "Add member" }).click();
    await expect(add).toBeHidden();
    await expect(toast(page)).toHaveText("Member added");
  };
  const members = await openTab(page, "Members");
  const opener = members.getByRole("button", { name: "Add member" });
  await openDialog(page, opener, "Add member");
  await addMember("Su");

  // Opened from the keyboard, with the pointer still on the toast.
  await toast(page).locator("div").hover();
  await opener.press("Enter");
  await expect(toast(page)).toHaveText("", { timeout: 1_000 });
  await page.mouse.move(0, 0);
  await addMember("Mya");
  await expect(toast(page)).toHaveText("", { timeout: 5_000 });
});

// The sidebar is wider from lg, and the toast's offset follows it.
for (const [width, sidebarWidth] of [
  [768, 240],
  [1024, 280],
] as const) {
  test(`${width}px: the toast is centred beside a ${sidebarWidth}px sidebar`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await groupOfTwo(page, "E2E toast beside sidebar");
    const members = await openTab(page, "Members");
    const add = await openDialog(
      page,
      members.getByRole("button", { name: "Add member" }),
      "Add member",
    );
    await add.getByLabel("Name").fill("Su");
    await add.getByRole("button", { name: "Add member" }).click();
    await expect(toast(page)).toHaveText("Member added");
    const box = (await toast(page).locator("div").boundingBox())!;
    const sidebar = (await page.locator("aside").first().boundingBox())!;
    expect(sidebar.width).toBe(sidebarWidth);
    const mainCentre = (sidebar.width + width) / 2;
    expect(Math.abs(box.x + box.width / 2 - mainCentre)).toBeLessThan(2);
  });
}

test("a toast's ✕ takes it away at once", async ({ page }) => {
  await groupOfTwo(page, "E2E toast dismiss");
  const members = await openTab(page, "Members");
  const add = await openDialog(
    page,
    members.getByRole("button", { name: "Add member" }),
    "Add member",
  );
  await add.getByLabel("Name").fill("Su");
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(toast(page)).toHaveText("Member added");
  // Under 4 s, when it leaves by itself.
  await toast(page).getByRole("button", { name: "Dismiss" }).click();
  await expect(toast(page)).toHaveText("", { timeout: 1_000 });
});

test("dialogs close from the ✕ in their title row, with no footer Close", async ({
  page,
}) => {
  await groupOfTwo(page, "E2E dialog close");
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await expect(add.getByRole("button", { name: "Close" })).not.toHaveText(
    "Close",
  );
  await add.getByRole("button", { name: "Close" }).click();
  await expect(add).toBeHidden();
});

for (const [name, viewport, handle] of [
  ["phone", { width: 375, height: 812 }, 3],
  ["desktop", { width: 1280, height: 900 }, 0],
] as const) {
  test(`${name}: a dialog's ✕ sits in its top right corner, level with the title`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await groupOfTwo(page, "E2E close corner");
    const add = await openDialog(page, addExpenseOpener(page), "Add expense");
    const dialog = (await add.boundingBox())!;
    const close = (await add
      .getByRole("button", { name: "Close" })
      .boundingBox())!;
    const title = (await add
      .getByRole("heading", { name: "Add expense" })
      .boundingBox())!;
    const right = dialog.x + dialog.width - (close.x + close.width);
    const top = close.y - dialog.y;
    // The same gap to both edges (a phone's drag handle adds 3px).
    expect(Math.abs(top - right - handle)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(close.y + close.height / 2 - (title.y + title.height / 2)),
    ).toBeLessThanOrEqual(1);
  });
}

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("a save's toast leaves when a dialog opens, so it never covers the dialog's button", async ({
    page,
  }) => {
    await groupOfTwo(page, "E2E toast leaves");
    const add = await openDialog(page, addExpenseOpener(page), "Add expense");
    const save = add.getByRole("button", { name: "Add expense" });
    const fill = async () => {
      await add.getByLabel("Amount (MMK)").fill("2000");
      await add
        .getByRole("radiogroup", { name: "Paid by" })
        .getByRole("radio", { name: "Aung", exact: true })
        .check();
    };
    await fill();
    await save.click();
    await expect(add).toBeHidden();
    await expect(toast(page)).toHaveText("Expense added");

    // Short timeouts: after 4 s the toast leaves by itself.
    await openDialog(page, addExpenseOpener(page), "Add expense");
    await expect(toast(page)).toHaveText("", { timeout: 1_000 });
    await fill();
    await save.click({ timeout: 1_000 });
    await expect(add).toBeHidden();
    await expect(page.getByRole("tab", { name: "Expenses 2" })).toBeVisible();
  });

  test("the ☰ Menu opens the drawer and its ✕ closes it", async ({ page }) => {
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await waitForHydration(menu);
    await expect(menu).not.toHaveText("Menu");
    await menu.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();
    const close = drawer.getByRole("button", { name: "Close menu" });
    // No groups on this device: New group stays here (Home's own button is
    // behind the drawer), the note about the list does not.
    await expect(drawer.getByRole("link", { name: "New group" })).toBeVisible();
    await expect(drawer.getByText("Groups opened on this device.")).toHaveCount(
      0,
    );
    // Focus starts on the panel, so the ✕ does not open looking chosen.
    await expect(drawer.locator("[data-drawer-panel]")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    // Top right, on the logo's row.
    const logo = await drawer
      .getByRole("link", { name: "Shinn home" })
      .boundingBox();
    const x = await close.boundingBox();
    expect(Math.abs(x!.y - logo!.y)).toBeLessThan(12);
    await close.click();
    await expect(drawer).toBeHidden();
  });
});

test("the 404 page offers Go to your groups and New group", async ({
  page,
}) => {
  await page.goto("/no-such-page");
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Page not found · Shinn");
  await page.getByRole("link", { name: "New group" }).last().click();
  await expect(page).toHaveURL(/\/groups\/new$/);
  await page.goBack();
  await page.getByRole("link", { name: "Go to your groups" }).click();
  await expect(page).toHaveURL(/\/$/);
});
