import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  openMember,
  openTab,
  steppedBack,
  toast,
  waitForHydration,
} from "./helpers";

// The server with signing in on (playwright.config.ts). Every other spec runs
// where it is off, as on a copy with no Google keys.
test.use({ baseURL: "http://127.0.0.1:3101" });

type Person = { sub: string; name: string; email: string };

/** Someone new each time, so no test finds another's account. */
const person = (): Person => ({
  sub: randomUUID(),
  name: "Su Myat",
  email: "su@example.com",
});

/**
 * Stands in for Google's page: our start route answers with a redirect there,
 * which is read here instead of followed, and the browser returns at once as
 * this person. fakeGoogle.mjs then answers the server.
 */
async function googleSignsIn(page: Page, who: Person) {
  await page.route("**/api/auth/google/start", async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    const google = new URL(response.headers()["location"]);
    const claims = { nonce: google.searchParams.get("nonce"), ...who };
    const back = new URL(google.searchParams.get("redirect_uri")!);
    back.search = new URLSearchParams({
      state: google.searchParams.get("state")!,
      code: Buffer.from(JSON.stringify(claims)).toString("base64url"),
    }).toString();
    await route.fulfill({
      contentType: "text/html",
      body: `<script>location.replace(${JSON.stringify(back.href)})</script>`,
    });
  });
}

/** Signs in from wherever the page's "Sign in" is. */
async function signIn(page: Page, who: Person) {
  await googleSignsIn(page, who);
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: "Sign in", exact: true }).first(),
    "Keep your groups",
  );
  await dialog.getByRole("link", { name: "Continue with Google" }).click();
  await expect(toast(page)).toHaveText("Signed in");
  await expect(page).toHaveURL("/");
}

async function createGroup(page: Page, name: string, members: string[] = []) {
  await page.goto("/groups/new");
  const create = page.getByRole("button", { name: "Create group" });
  await waitForHydration(create);
  await page.getByLabel("Group name").fill(name);
  const box = page.getByLabel("Who's in it?", { exact: true });
  for (const member of members) {
    await box.fill(member);
    await box.press("Enter");
  }
  await create.click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
}

const groupRow = (page: Page, name: string) =>
  page.getByRole("main").getByRole("link", { name: new RegExp(`^${name}`) });

/** Home with no groups; the Menu has the same line. */
const firstVisit = (page: Page) =>
  page.getByRole("main").getByText("Used Shinn before?");

test("groups follow the person to another device, both ways, and leave it on signing out", async ({
  page,
  browser,
}) => {
  const su = person();
  await createGroup(page, "E2E Bagan");
  await page.goto("/");
  await expect(page.getByText("1 group on this device")).toBeVisible();
  await signIn(page, su);
  await expect(page.getByText("1 group in your account")).toBeVisible();

  // Another device, with nothing on it.
  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto("/");
  await expect(firstVisit(phone)).toBeVisible();
  await signIn(phone, su);
  await expect(groupRow(phone, "E2E Bagan")).toBeVisible();

  // A group made there shows here once this tab is looked at again (a load).
  await createGroup(phone, "E2E Office");
  await expect(async () => {
    await page.reload();
    await expect(groupRow(page, "E2E Office")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  // Signing out from a group's page goes Home and empties the list there.
  await phone.bringToFront();
  const account = await openDialog(
    phone,
    phone.getByRole("button", { name: /^Su Myat/ }),
    "Your account",
  );
  await expect(account.getByText("su@example.com · Google")).toBeVisible();
  await account.getByRole("button", { name: "Sign out" }).click();
  await expect(toast(phone)).toHaveText("Signed out");
  await expect(phone).toHaveURL("/");
  await expect(firstVisit(phone)).toBeVisible();
  await phone.reload();
  await expect(firstVisit(phone)).toBeVisible();
  await expect(groupRow(phone, "E2E Bagan")).toHaveCount(0);
  // The other browser is still signed in.
  await page.reload();
  await expect(page.getByText("2 groups in your account")).toBeVisible();
  await other.close();
});

test("who the person is in a group is kept in the account, and a changed answer too", async ({
  page,
  browser,
}) => {
  const su = person();
  await page.goto("/");
  await signIn(page, su);
  await createGroup(page, "E2E who", ["Aung", "Bo"]);
  const expense = await openDialog(page, addExpenseOpener(page), "Add expense");
  await expense.getByLabel("Amount (MMK)").fill("10");
  await expense
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  await expense.getByRole("button", { name: "Add expense" }).click();
  await expect(expense).toBeHidden();
  await steppedBack(page);
  const ask = page.getByRole("region", { name: "Who are you?" });
  await ask.getByRole("button", { name: "Bo", exact: true }).click();

  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto("/");
  await signIn(phone, su);
  // 10 split two ways, paid by Aung.
  await expect(groupRow(phone, "E2E who")).toContainText("You owe 5 MMK");

  // Changed there, it changes here.
  await groupRow(phone, "E2E who").click();
  const members = await openTab(phone, "Members");
  const aung = await openMember(phone, members, "Aung");
  await aung.getByRole("button", { name: "This is me" }).click();
  await expect(async () => {
    await page.goto("/");
    await expect(groupRow(page, "E2E who")).toContainText(
      "You get back 5 MMK",
      { timeout: 1_000 },
    );
  }).toPass({ timeout: 15_000 });
  await other.close();
});

test("signing out and deleting say when they fail; deleting asks first and keeps the list here", async ({
  page,
}) => {
  const su = person();
  await createGroup(page, "E2E stays");
  await signIn(page, su);
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: /^Su Myat/ }),
    "Your account",
  );
  // No connection: the dialog stays open with the reason, and nothing is lost.
  await page.route("**/api/account", (route) =>
    route.abort("internetdisconnected"),
  );
  await dialog.getByRole("button", { name: "Sign out" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    /^Error: Could not save this device's groups to your account/,
  );
  await page.unroute("**/api/account");

  await page.route("/", (route) =>
    route.request().headers()["next-action"]
      ? route.abort("internetdisconnected")
      : route.continue(),
  );
  await dialog.getByRole("button", { name: "Sign out" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(/^Error: Connection/);
  await dialog.getByRole("button", { name: "Delete account…" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete account?" });
  await expect(confirm.getByRole("alert")).toHaveCount(0);
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(confirm.getByRole("alert")).toHaveText(/^Error: Connection/);
  await page.unroute("/");

  // Closed on the question, it opens again on the account, not on Delete.
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await openDialog(
    page,
    page.getByRole("button", { name: /^Su Myat/ }),
    "Your account",
  );
  await dialog.getByRole("button", { name: "Delete account…" }).click();
  await expect(confirm.getByRole("alert")).toHaveCount(0);
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(toast(page)).toHaveText("Account deleted");
  await expect(confirm).toBeHidden();
  await expect(page.getByText("1 group on this device")).toBeVisible();

  // Signing in again starts an account with nothing but this device's list.
  await signIn(page, su);
  await expect(page.getByText("1 group in your account")).toBeVisible();
});

test("phone: signs in from Home's card and out from the Menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await createGroup(page, "E2E phone");
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Keep your groups" }),
  ).toBeVisible();
  await googleSignsIn(page, person());
  const offer = await openDialog(
    page,
    page.getByRole("main").getByRole("button", { name: "Sign in" }),
    "Keep your groups",
  );
  await offer.getByRole("link", { name: "Continue with Google" }).click();
  await expect(page.getByText("1 group in your account")).toBeVisible();

  const menu = await openDialog(
    page,
    page.getByRole("button", { name: "Menu", exact: true }),
    "Menu",
  );
  await menu.getByRole("button", { name: /^Su Myat/ }).click();
  await page
    .getByRole("dialog", { name: "Your account" })
    .getByRole("button", { name: "Sign out" })
    .click();
  await expect(toast(page)).toHaveText("Signed out");
  await expect(menu).toBeHidden();
  await expect(firstVisit(page)).toBeVisible();
});

test("a sign-in that did not work says so on Home, once", async ({ page }) => {
  await page.goto("/api/auth/google/callback?state=other&code=c");
  await expect(toast(page)).toHaveText("Could not sign in. Please try again.");
  await expect(page).toHaveURL("/");
  await page.reload();
  await waitForHydration(page.getByRole("button", { name: "Sign in" }).first());
  await expect(toast(page)).toHaveText("");
});
