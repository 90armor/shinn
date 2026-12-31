import { expect, test, type Page } from "@playwright/test";
import { openDialog, waitForHydration } from "./helpers";

/** Creates a group through the form; returns its id (as in shareAndRecent.spec.ts). */
async function createGroup(page: Page, name: string): Promise<string> {
  await page.goto("/groups/new");
  const create = page.getByRole("button", { name: "Create group" });
  // A click before hydration is a native form POST (docs/decisions.md).
  await waitForHydration(create);
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: "USD" }).check();
  await create.click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname.split("/")[2];
}

/** Marks the window; still true later only if no full page load happened in between. */
async function markNoReload(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __noReload: boolean }).__noReload = true;
  });
}

async function expectNoReload(page: Page) {
  expect(
    await page.evaluate(
      () => (window as unknown as { __noReload?: boolean }).__noReload,
    ),
  ).toBe(true);
}

test.describe("desktop sidebar", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("lists this device's groups, marks the open one, and links to groups, New group and home", async ({
    page,
  }) => {
    const firstId = await createGroup(page, "E2E nav first");
    const secondId = await createGroup(page, "E2E nav second");
    const nav = page.getByRole("navigation", { name: "Groups" });
    const first = nav.getByRole("link", { name: "E2E nav first" });
    const second = nav.getByRole("link", { name: "E2E nav second" });

    const groups = nav.getByRole("link", { name: "Groups", exact: true });
    await expect(groups).not.toHaveAttribute("aria-current");
    await expect(second).toHaveAttribute("aria-current", "page");
    await expect(first).not.toHaveAttribute("aria-current");
    // The phone bar is not drawn at this width.
    await expect(
      page.getByRole("button", { name: "Menu", exact: true }),
    ).toBeHidden();

    // Client-side navigation: the sidebar stays, the mark moves.
    await waitForHydration(first);
    await markNoReload(page);
    await first.click();
    await expect(page).toHaveURL(`/groups/${firstId}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "E2E nav first" }),
    ).toBeVisible();
    await expect(first).toHaveAttribute("aria-current", "page");
    await expect(second).not.toHaveAttribute("aria-current");
    await expectNoReload(page);

    // Rename in the Edit group Modal: the sidebar shows it without a reload.
    const dialog = await openDialog(
      page,
      page.getByRole("button", { name: "Edit group" }),
      "Edit group",
    );
    await dialog.getByLabel("Group name").fill("E2E nav renamed");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      nav.getByRole("link", { name: "E2E nav renamed" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(first).toHaveCount(0);
    await expectNoReload(page);

    await nav.getByRole("link", { name: "New group" }).click();
    await expect(page).toHaveURL("/groups/new");
    await expect(
      nav.getByRole("link", { name: "E2E nav second" }),
    ).not.toHaveAttribute("aria-current");
    await expect(
      nav.getByRole("link", { name: "E2E nav renamed" }),
    ).not.toHaveAttribute("aria-current");

    await groups.click();
    await expect(page).toHaveURL("/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Your groups" }),
    ).toBeVisible();
    await expect(groups).toHaveAttribute("aria-current", "page");
    await expect(second).toHaveAttribute("href", `/groups/${secondId}`);
  });

  test("first visit: Home has one button to create a group, and the sidebar no note, until there is a group", async ({
    page,
  }) => {
    const nav = page.getByRole("navigation", { name: "Groups" });
    const newGroup = nav.getByRole("link", { name: "New group" });
    const note = nav.getByText("only in this browser");

    await page.goto("/");
    await expect(
      page.getByRole("main").getByRole("link", { name: "Create a group" }),
    ).toBeVisible();
    await expect(newGroup).toHaveCount(0);
    await expect(note).toHaveCount(0);
    await expect(
      nav.getByRole("link", { name: "Groups", exact: true }),
    ).toHaveCount(0);

    // Another page has no such button of its own.
    await page.goto("/about");
    await expect(note).toHaveCount(0);
    await expect(newGroup).toBeVisible();

    await createGroup(page, "E2E nav first visit");
    await page.goto("/");
    await expect(
      nav.getByRole("link", { name: "E2E nav first visit" }),
    ).toBeVisible();
    await expect(newGroup).toBeVisible();
    await expect(note).toBeVisible();
  });

  // The HTML itself: with JavaScript off a browser shows only the Suspense
  // fallback, not the server render of the nav that replaces it. With New
  // group, Groups and the note left out here, they would jump in after hydration for
  // everyone who has groups.
  test("the server's HTML has New group, Groups and the note in every copy of the nav", async ({
    request,
  }) => {
    const html = await (await request.get("/")).text();
    const navs = html.match(/<nav aria-label="Groups"[\s\S]*?<\/nav>/g) ?? [];
    // At least the real sidebar and drawer (and today the fallback's sidebar).
    expect(navs.length).toBeGreaterThanOrEqual(2);
    for (const nav of navs) {
      expect(nav).toContain('href="/groups/new"');
      expect(nav).toContain("</svg>Groups</a>");
      expect(nav).toContain("only in this browser");
    }
  });

  test("Home lists the last updated first with its day; opening a group changes neither, and moves it to the top of the sidebar's 3", async ({
    page,
  }) => {
    const nav = page.getByRole("navigation", { name: "Groups" });
    const inNav = nav.getByRole("listitem");
    const home = page
      .getByRole("main")
      .getByRole("region", { name: "Your groups" })
      .getByRole("link", { name: /E2E dated/ });
    for (const name of ["one", "two", "three", "four"])
      await createGroup(page, `E2E dated ${name}`);
    // The 3 opened last, without the first one.
    await expect(inNav).toHaveText([
      "E2E dated four",
      "E2E dated three",
      "E2E dated two",
    ]);

    // A home row also holds the initials, the summary line and the status.
    // Updated today: the local time, "2:05 PM" (the format is unit-tested).
    const row = (name: string) =>
      new RegExp(`E2E dated ${name}.*\\d{1,2}:\\d{2} [AP]M`);
    await nav.getByRole("link", { name: "Groups", exact: true }).click();
    await expect(home).toHaveText(["four", "three", "two", "one"].map(row));

    // Opening the first group is not an update: only the sidebar moves.
    await home.last().click();
    await expect(
      page.getByRole("heading", { level: 1, name: "E2E dated one" }),
    ).toBeVisible();
    await expect(inNav).toHaveText([
      "E2E dated one",
      "E2E dated four",
      "E2E dated three",
    ]);
    await nav.getByRole("link", { name: "Groups", exact: true }).click();
    await expect(home).toHaveText(["four", "three", "two", "one"].map(row));

    // Renaming it is: it moves to the top of Home without a reload.
    await home.last().click();
    const dialog = await openDialog(
      page,
      page.getByRole("button", { name: "Edit group" }),
      "Edit group",
    );
    await dialog.getByLabel("Group name").fill("E2E dated renamed");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await nav.getByRole("link", { name: "Groups", exact: true }).click();
    await expect(home).toHaveText(["renamed", "four", "three", "two"].map(row));
  });

  test("a change made on another device moves the group up after a reload", async ({
    page,
    browser,
  }) => {
    const tag = Date.now().toString(36);
    const older = `E2E elsewhere older ${tag}`;
    const olderId = await createGroup(page, older);
    await createGroup(page, `E2E elsewhere newer ${tag}`);
    await page.goto("/");
    const recent = page
      .getByRole("main")
      .getByRole("region", { name: "Your groups" })
      .getByRole("link")
      .filter({ hasText: tag });
    await expect(recent.first()).toContainText("newer");

    // Another device (its own storage) renames the older group.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await otherPage.goto(`/groups/${olderId}`);
    const dialog = await openDialog(
      otherPage,
      otherPage.getByRole("button", { name: "Edit group" }),
      "Edit group",
    );
    await dialog.getByLabel("Group name").fill(`${older} edited`);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await other.close();

    // This device asks the server on load: the older group is now first
    // (under the name this device last saw; it updates when opened).
    await page.reload();
    await expect(recent.first()).toContainText(older);
  });

  // ShareGroup's "Group created" notice is a server prop: with an in-app link
  // away and Back, a cached tree could show it again (docs/decisions/
  // groups-members.md › Share link).
  test("Back to a new group after following New group does not show the Group created notice again", async ({
    page,
  }) => {
    await createGroup(page, "E2E nav notice");
    const notice = page.getByText(
      "Group created — save this link to come back.",
    );
    await expect(notice).toBeVisible();

    const newGroup = page
      .getByRole("navigation", { name: "Groups" })
      .getByRole("link", { name: "New group" });
    await waitForHydration(newGroup);
    await newGroup.click();
    await expect(page).toHaveURL("/groups/new");
    await page.goBack();
    await expect(
      page.getByRole("heading", { level: 1, name: "E2E nav notice" }),
    ).toBeVisible();
    await expect(notice).toHaveCount(0);
  });
});

test.describe("phone menu", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("Menu opens the nav in a drawer; Esc, Close, the backdrop, a link or reaching desktop width closes it", async ({
    page,
  }) => {
    await createGroup(page, "E2E nav phone");
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    const drawer = page.getByRole("dialog", { name: "Menu" });
    const openMenu = () => openDialog(page, menu, "Menu");

    // A group page has its own phone bar ("‹ Groups" and "⋯"), not Menu
    // (e2e/groupHeader.spec.ts); home has Menu and lists the group.
    await expect(
      page.getByRole("button", { name: "Group menu" }),
    ).toBeVisible();
    await expect(menu).toBeHidden();
    await page.goto("/");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await openMenu();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await expect(
      drawer.getByRole("link", { name: "E2E nav phone" }),
    ).toBeVisible();

    // Esc closes it and the browser returns focus to Menu.
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toBeFocused();

    // Close closes it; so does a tap on the backdrop (right of the 300px
    // panel), but a tap inside the panel does not.
    await openMenu();
    await drawer.getByRole("button", { name: "Close" }).click();
    await expect(drawer).toBeHidden();
    await openMenu();
    const panel = await drawer.boundingBox();
    if (!panel) throw new Error("drawer has no box");
    await page.mouse.click(panel.x + 8, panel.y + panel.height / 2);
    await expect(drawer).toBeVisible();
    await page.mouse.click(panel.x + panel.width + 20, 400);
    await expect(drawer).toBeHidden();

    // Groups on Home, already the page behind: it closes, and Home stays.
    await openMenu();
    await drawer.getByRole("link", { name: "Groups", exact: true }).click();
    await expect(drawer).toBeHidden();
    await expect(page).toHaveURL("/");

    // Following a link closes it.
    await openMenu();
    await drawer.getByRole("link", { name: "New group" }).click();
    await expect(page).toHaveURL("/groups/new");
    await expect(drawer).toBeHidden();

    // Turned to desktop width with the menu open: it closes, and the page is
    // usable (an open modal dialog would leave the sidebar inert).
    await page.goto("/");
    await openMenu();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(drawer).toBeHidden();
    await page
      .getByRole("navigation", { name: "Groups" })
      .getByRole("link", { name: "New group" })
      .click();
    await expect(page).toHaveURL("/groups/new");
  });
});
