import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  markPaid,
  openDialog,
  toast,
  waitForHydration,
} from "./helpers";

const RECENT_GROUPS_KEY = "shinn.recentGroups";

/**
 * Creates a group through the form; returns its id. The action redirects to
 * ?created=1 and the page then drops the query from the address bar, so the
 * URL a user bookmarks or copies is the plain group link.
 */
async function createGroup(page: Page, name: string): Promise<string> {
  await page.goto("/groups/new");
  const create = page.getByRole("button", { name: "Create group" });
  // A click before hydration is a native form POST (docs/decisions.md).
  await waitForHydration(create);
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("radio", { name: "USD" }).check();
  await create.click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split("/")[2];
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return id;
}

/** True once this device's recent list holds the id (written by an effect after hydration). */
async function waitForRecent(page: Page, id: string, present: boolean) {
  await expect
    .poll(() =>
      page.evaluate(
        ([key, groupId]) => (localStorage.getItem(key) ?? "").includes(groupId),
        [RECENT_GROUPS_KEY, id] as const,
      ),
    )
    .toBe(present);
}

test("create a group: notice, Share link field, Copy link copies origin + path only, title and noindex", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const id = await createGroup(page, "E2E share");

  await expect(
    page.getByText("Group created — save this link to come back."),
  ).toBeVisible();
  const share = page.getByRole("region", { name: "Share this group" });
  await expect(
    share.getByText(
      "Anyone with it can view and edit this group; there is no login.",
    ),
  ).toBeVisible();

  // Tab title after the redirect from "Create a group" (it used to stay).
  await expect(page).toHaveTitle("E2E share · Shinn");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );

  // Right after creating, the Share link field copies the plain link.
  const link = `${baseURL}/groups/${id}`;
  const input = share.getByLabel("Share link");
  // The full URL appears after hydration (the server knows no origin).
  await expect(input).toHaveValue(link);
  const copy = share.getByRole("button", { name: "Copy link" });
  await waitForHydration(copy);
  await copy.click();
  await expect(toast(page)).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

  // A second copy must change the live region again, or screen readers
  // announce nothing: the toast clears, then says "Link copied" again.
  // Text changes are recorded by a MutationObserver (no accessible selector
  // sees a transient empty state).
  await toast(page).evaluate((status) => {
    const seen: string[] = [];
    (window as unknown as { statusSeen: string[] }).statusSeen = seen;
    new MutationObserver(() => seen.push(status.textContent ?? "")).observe(
      status,
      { childList: true, characterData: true, subtree: true },
    );
  });
  await copy.click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { statusSeen: string[] }).statusSeen,
      ),
    )
    .toEqual(["", "Link copied"]);

  // Opened with some other query (e.g. a link shared in a chat app): the
  // notice and the field are gone; the header's Copy link icon still copies
  // origin + path only, and shows a tick for a moment.
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await page.goto(`/groups/${id}?ref=chat`);
  await expect(share).toHaveCount(0);
  await expect(
    page.getByText("Group created — save this link to come back."),
  ).toHaveCount(0);
  const headerCopy = page.getByRole("button", { name: "Copy link" });
  await waitForHydration(headerCopy);
  await headerCopy.click();
  await expect(toast(page)).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  // The toast goes after 4 s.
  await expect(toast(page)).toHaveText("", { timeout: 5_000 });
});

test("a visited group is listed on the home page and the link opens it", async ({
  page,
}) => {
  const id = await createGroup(page, "E2E recent");
  await waitForRecent(page, id, true);

  await page.goto("/");
  // In main: the sidebar has a "Your groups" region too (from md).
  const recent = page
    .getByRole("main")
    .getByRole("region", { name: "Your groups" });
  await recent.getByRole("link", { name: "E2E recent" }).click();
  await expect(page).toHaveURL(new RegExp(`/groups/${id}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: "E2E recent" }),
  ).toBeVisible();
});

test("a 12th group drops none: Show all on Home reaches the oldest, with its summary", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const oldest = await createGroup(page, "E2E oldest");
  await waitForRecent(page, oldest, true);
  // 10 more, changed later than the oldest. The server does not know these
  // ids, so it leaves their dates alone.
  await page.evaluate((key) => {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    const others = Array.from({ length: 10 }, (_, i) => ({
      id: crypto.randomUUID(),
      name: `Other ${i + 1}`,
      updatedAt: new Date(Date.now() + (i + 1) * 60_000).toISOString(),
    }));
    localStorage.setItem(key, JSON.stringify([...others, ...list]));
  }, RECENT_GROUPS_KEY);
  const newest = await createGroup(page, "E2E newest");
  await waitForRecent(page, newest, true);
  await waitForRecent(page, oldest, true);

  await page.goto("/");
  const main = page.getByRole("main");
  const rows = main.getByRole("listitem");
  const row = main.getByRole("link", { name: /E2E oldest/ });
  await expect(main.getByText("12 groups on this device")).toBeVisible();
  await expect(rows).toHaveCount(10);
  await expect(row).toHaveCount(0);

  await main.getByRole("button", { name: "Show all 12" }).click();
  await expect(rows).toHaveCount(12);
  // The 12th row is in the second batch of summaries.
  await expect(row).toContainText("No expenses yet");
  const fewer = main.getByRole("button", { name: "Show fewer" });
  await expect(fewer).toBeFocused();
  await fewer.click();
  await expect(rows).toHaveCount(10);
  // On screen, over the fixed New group bar.
  const showAll = main.getByRole("button", { name: "Show all 12" });
  await expect(showAll).toBeInViewport({ ratio: 1 });
  const bar = main.getByRole("link", { name: "New group", exact: true });
  const showAllBox = (await showAll.boundingBox())!;
  expect(showAllBox.y + showAllBox.height).toBeLessThan(
    (await bar.boundingBox())!.y,
  );

  // Open, it is marked in the sidebar though not among the first 10 there.
  await showAll.click();
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/groups/${oldest}$`));
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(
    page
      .getByRole("navigation", { name: "Groups" })
      .getByRole("link", { name: /E2E oldest/ }),
  ).toHaveAttribute("aria-current", "page");
});

test("a missing group shows the custom 404 and leaves the recent list", async ({
  page,
}) => {
  // Two ids that are in no DB: one visited (gone), one not (kept).
  const gone = randomUUID();
  const kept = randomUUID();
  await page.goto("/");
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    RECENT_GROUPS_KEY,
    JSON.stringify([
      { id: gone, name: "Gone trip" },
      { id: kept, name: "Kept trip" },
    ]),
  ] as const);

  await page.goto(`/groups/${gone}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Group not found" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Group not found · Shinn");
  await waitForRecent(page, gone, false);

  await page.getByRole("link", { name: "Go to your groups" }).click();
  // In main: the sidebar has a "Your groups" region too (from md).
  const recent = page
    .getByRole("main")
    .getByRole("region", { name: "Your groups" });
  await expect(recent.getByRole("link", { name: "Kept trip" })).toBeVisible();
  await expect(recent.getByRole("link", { name: "Gone trip" })).toHaveCount(0);
});

test("home: first visit, then a row with the group's summary and status, and the phone New group bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const main = page.getByRole("main");

  // First visit (no groups on this device): the welcome and Create a group.
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Split group costs and see who pays whom",
    }),
  ).toBeVisible();
  // The example's 2 expenses and 2 payments, then the three steps.
  await expect(main.getByRole("listitem")).toHaveCount(4 + 3);
  await expect(
    main.getByRole("listitem").filter({ hasText: "Mya pays Aung" }),
  ).toContainText("40,000 MMK");
  await expect(
    main.getByRole("listitem").filter({ hasText: "Settle up" }),
  ).toBeVisible();
  await expect(
    main.getByRole("link", { name: "Create a group", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your groups" })).toHaveCount(
    0,
  );

  // A USD group of two; Aung pays 20.00 for both, so Bo Bo owes him 10.00.
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E home row");
  await page.getByRole("radio", { name: "USD" }).check();
  for (const member of ["Aung", "Bo Bo"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  const id = new URL(page.url()).pathname.split("/")[2];
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (USD)").fill("20.00");
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await waitForRecent(page, id, true);

  // Home through the in-app "‹ Groups" link: the row has the group header's
  // line and "1 to settle".
  await page.getByRole("link", { name: "Groups", exact: true }).click();
  await expect(page).toHaveURL("/");
  const row = main
    .getByRole("region", { name: "Your groups" })
    .getByRole("link", { name: /E2E home row/ });
  await expect(row).toContainText("USD · 2 members · 20.00 spent");
  await expect(row).toContainText("1 to settle");
  await expect(main.getByText("1 group on this device")).toBeVisible();

  // The phone bar's New group is on screen, at the bottom edge.
  const bar = main.getByRole("link", { name: "New group", exact: true });
  await expect(bar).toBeInViewport({ ratio: 1 });
  const box2 = (await bar.boundingBox())!;
  expect(box2.y + box2.height).toBeGreaterThan(812 - 40);

  // Mark it paid, then back home through "‹ Groups" again: the home page was
  // kept hidden (<Activity>), and showing it asks the server again.
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/groups/${id}$`));
  // The home page stays mounted but hidden (<Activity>): its bar with it.
  await expect(bar).toBeHidden();
  await markPaid(
    page.getByRole("button", {
      name: "Mark paid Bo Bo pays Aung 10.00 USD",
      exact: true,
    }),
  );
  await expect(page.getByText("Everyone is settled up")).toBeVisible();
  await page.getByRole("link", { name: "Groups", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(row).toContainText("Settled up");

  // The bar opens New group.
  await bar.click();
  await expect(page).toHaveURL("/groups/new");

  // From md the bar is hidden; New group sits by the heading instead (role
  // queries skip hidden elements, so one link is left in main).
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const header = main.getByRole("link", { name: "New group", exact: true });
  await expect(header).toHaveCount(1);
  const heading = (await main
    .getByRole("heading", { level: 1, name: "Your groups" })
    .boundingBox())!;
  const link = (await header.boundingBox())!;
  expect(
    Math.abs(link.y + link.height - (heading.y + heading.height)),
  ).toBeLessThan(40);
});
