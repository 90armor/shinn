import { expect, test, type Page } from "@playwright/test";
import { addExpenseOpener, openDialog, waitForHydration } from "./helpers";

// The group header (review PR A): the compact Share link field, the total
// spent in the meta line, and on phones a "‹ Groups" + "⋯" bar in place of
// the header buttons and the layout's Logo + Menu bar.

async function createGroup(page: Page, name: string): Promise<string> {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  // Enter before hydration would send the form instead of adding a chip.
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: "MMK" }).check();
  for (const member of ["Aung", "Bo Bo"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname;
}

async function addExpense(page: Page, amount: string) {
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill(amount);
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
}

test("desktop: the meta line adds the total spent; the Share link field copies the link", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const path = await createGroup(page, "E2E header");
  const meta = page.getByText(/^MMK · 2 members/);
  // Nothing spent yet: no "spent" part.
  await expect(meta).toHaveText("MMK · 2 members");

  await addExpense(page, "120,000");
  await addExpense(page, "68,000");
  await expect(meta).toHaveText("MMK · 2 members · 188,000 spent");

  // From md up: the header buttons show, the phone bar does not.
  await expect(
    page.getByRole("button", { name: "Share summary" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit group" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Group menu" })).toBeHidden();

  await page.reload();
  const share = page.getByRole("region", { name: "Share this group" });
  await expect(share.getByLabel("Share link")).toHaveValue(`${baseURL}${path}`);
  const copy = share.getByRole("button", { name: "Copy link" });
  await waitForHydration(copy);
  await copy.click();
  await expect(share.getByRole("status")).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${baseURL}${path}`,
  );
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("‹ Groups and ⋯ replace the header buttons; ⋯ holds Copy link, Share summary and Settings", async ({
    page,
    context,
    baseURL,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const path = await createGroup(page, "E2E phone header");

    // Right after creating: the notice and the field show on the page.
    const pageShare = page
      .getByRole("main")
      .getByRole("region", { name: "Share this group" });
    await expect(
      page.getByText("Group created — save this link to come back."),
    ).toBeVisible();
    await expect(pageShare).toBeVisible();

    await addExpense(page, "6,000");
    await page.goto(path);

    // One bar: the group's own, not the layout's Logo + Menu.
    await expect(
      page.getByRole("button", { name: "Menu", exact: true }),
    ).toBeHidden();
    await expect(page.getByRole("link", { name: "Shinn home" })).toBeHidden();
    // The header buttons and the page's Share link field are hidden.
    await expect(
      page.getByRole("button", { name: "Share summary" }),
    ).toBeHidden();
    await expect(page.getByRole("button", { name: "Edit group" })).toBeHidden();
    await expect(pageShare).toBeHidden();
    // The hero is the first thing under the name and meta line.
    await expect(page.getByText("MMK · 2 members · 6,000 spent")).toBeVisible();

    const more = page.getByRole("button", { name: "Group menu" });
    const openMenu = () => openDialog(page, more, "E2E phone header");

    // ⋯ → Copy link: the link on the clipboard, the sheet stays open.
    let menu = await openMenu();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await menu.getByRole("button", { name: "Copy link" }).click();
    await expect(menu.getByRole("status")).toHaveText("Link copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `${baseURL}${path}`,
    );

    // ⋯ → Share summary: the menu closes, Share summary opens.
    await menu.getByRole("button", { name: "Share summary" }).click();
    await expect(menu).toBeHidden();
    const summary = page.getByRole("dialog", { name: "Share summary" });
    await expect(summary).toBeVisible();
    await summary.getByRole("button", { name: "Close" }).click();
    await expect(summary).toBeHidden();

    // ⋯ → Settings: the Edit group dialog (rename, delete).
    menu = await openMenu();
    await menu.getByRole("button", { name: "Settings" }).click();
    await expect(menu).toBeHidden();
    const settings = page.getByRole("dialog", { name: "Edit group" });
    await expect(settings.getByLabel("Group name")).toHaveValue(
      "E2E phone header",
    );
    await settings.getByRole("button", { name: "Close" }).click();
    await expect(settings).toBeHidden();

    // ‹ Groups: the home page's groups list.
    await page.getByRole("link", { name: "Groups", exact: true }).click();
    await expect(page).toHaveURL("/");
    await expect(
      page.getByRole("button", { name: "Menu", exact: true }),
    ).toBeVisible();
  });
});
