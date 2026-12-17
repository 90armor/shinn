import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { waitForHydration } from "./helpers";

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
  await expect(share.getByRole("status")).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

  // A second copy must change the live region again, or screen readers
  // announce nothing: the status clears, then says "Link copied" again.
  // Text changes are recorded by a MutationObserver (no accessible selector
  // sees a transient empty state).
  await share.getByRole("status").evaluate((status) => {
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
  await expect(page.getByRole("status")).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await expect(page.getByRole("status")).toHaveText("", { timeout: 5_000 });
});

test("a visited group is listed on the home page and the link opens it", async ({
  page,
}) => {
  const id = await createGroup(page, "E2E recent");
  await waitForRecent(page, id, true);

  await page.goto("/");
  const recent = page.getByRole("region", {
    name: "Recent groups on this device",
  });
  await recent.getByRole("link", { name: "E2E recent" }).click();
  await expect(page).toHaveURL(new RegExp(`/groups/${id}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: "E2E recent" }),
  ).toBeVisible();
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
    page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Group not found · Shinn");
  await waitForRecent(page, gone, false);

  await page.getByRole("link", { name: "Go to the home page" }).click();
  const recent = page.getByRole("region", {
    name: "Recent groups on this device",
  });
  await expect(recent.getByRole("link", { name: "Kept trip" })).toBeVisible();
  await expect(recent.getByRole("link", { name: "Gone trip" })).toHaveCount(0);
});
