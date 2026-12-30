import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  toast,
  waitForHydration,
  steppedBack,
} from "./helpers";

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
  await steppedBack(page);
}

test("desktop: the meta line adds the total spent; the header buttons show, the phone bar does not", async ({
  page,
}) => {
  await createGroup(page, "E2E header");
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
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit group" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Group menu" })).toBeHidden();
});

test("desktop: when the browser refuses to copy, Copy link shows the link to copy by hand", async ({
  page,
  baseURL,
}) => {
  // Every clipboard write fails (no permission, or plain http on a LAN).
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () =>
      Promise.reject(new DOMException("denied", "NotAllowedError"));
  });
  const path = await createGroup(page, "E2E header no clipboard");
  await page.goto(path);
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Copy link" }),
    "Share link",
  );
  await expect(dialog.getByLabel("Share link")).toHaveValue(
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

    // Right after creating: the notice shows, and points to the share icon;
    // the link's field is in ⋯ only.
    const pageShare = page
      .getByRole("main")
      .getByRole("region", { name: "Share this group" });
    await expect(
      pageShare.getByText("Group created. Save its link to come back:"),
    ).toBeVisible();
    await expect(
      page.getByText("Group created — save this link to come back."),
    ).toBeHidden();
    await expect(pageShare.getByLabel("Share link")).toBeHidden();

    await addExpense(page, "6,000");
    await page.goto(path);

    // One bar: the group's own, not the layout's Logo + Menu.
    await expect(
      page.getByRole("button", { name: "Menu", exact: true }),
    ).toBeHidden();
    await expect(page.getByRole("link", { name: "Shinn home" })).toBeHidden();
    // The header buttons and the page's notice are hidden.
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
    // The toast shows inside the open sheet (the rest of the page is inert).
    await expect(toast(page)).toHaveText("Link copied");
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

    // ⋯ → About and privacy: the About page.
    menu = await openMenu();
    await menu.getByRole("link", { name: "About and privacy" }).click();
    await expect(page).toHaveURL("/about");
    await expect(
      page.getByRole("heading", { name: "About Shinn", level: 1 }),
    ).toBeVisible();
    await page.goto(path);

    // ‹ Groups: the home page's groups list.
    await page.getByRole("link", { name: "Groups", exact: true }).click();
    await expect(page).toHaveURL("/");
    await expect(
      page.getByRole("button", { name: "Menu", exact: true }),
    ).toBeVisible();
  });

  test("one bar on every group opened in the app, full width from 375 to 767px", async ({
    page,
  }) => {
    const first = await createGroup(page, "E2E bar first");
    await createGroup(page, "E2E bar second");
    const layoutMenu = page.getByRole("button", { name: "Menu", exact: true });
    const groupMenu = page.getByRole("button", { name: "Group menu" });

    // Second → home → first, all in-app links: the second page stays mounted
    // but hidden (<Activity>); its bar must not hide home's Menu, and the
    // first group gets its own bar.
    await page.getByRole("link", { name: "Groups", exact: true }).click();
    await expect(page).toHaveURL("/");
    await expect(layoutMenu).toBeVisible();
    const drawer = await openDialog(page, layoutMenu, "Menu");
    await drawer.getByRole("link", { name: "E2E bar first" }).click();
    await expect(page).toHaveURL(first);
    await expect(
      page.getByRole("heading", { level: 1, name: "E2E bar first" }),
    ).toBeVisible();
    await expect(groupMenu).toBeVisible();
    await expect(layoutMenu).toBeHidden();

    // The bar spans the screen and sits at the top at every phone width
    // (the page pads more from sm up).
    for (const width of [375, 700, 767]) {
      await page.setViewportSize({ width, height: 800 });
      await expect
        .poll(async () => {
          const box = await page
            .locator("[data-group-phone-bar]:visible")
            .boundingBox();
          return box && [box.x, box.y, box.width];
        })
        .toEqual([0, 0, width]);
    }
  });
});
