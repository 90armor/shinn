import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  openTab,
  toast,
  waitForHydration,
  steppedBack,
} from "./helpers";

// The phone's share menu (docs/decisions/groups-members.md › Phone share
// menu). Headless Chromium has no real one, so navigator.share is a recorder
// here; what a real phone does with the link or text is not covered.

type Recorded = {
  shares: ShareData[];
  copies: string[];
  /** The DOMException name the next shares reject with; "" = they work. */
  shareError: string;
  copyFails: boolean;
};

/** Replaces share and the clipboard's writeText with recorders. */
async function recordShares(page: Page) {
  await page.addInitScript(() => {
    const recorded: Recorded = {
      shares: [],
      copies: [],
      shareError: "",
      copyFails: false,
    };
    Object.assign(window, { recorded });
    Object.defineProperty(Navigator.prototype, "share", {
      configurable: true,
      value: (data: ShareData) => {
        recorded.shares.push(data);
        return recorded.shareError
          ? Promise.reject(new DOMException("x", recorded.shareError))
          : Promise.resolve();
      },
    });
    navigator.clipboard.writeText = (text) => {
      recorded.copies.push(text);
      return recorded.copyFails
        ? Promise.reject(new DOMException("x", "NotAllowedError"))
        : Promise.resolve();
    };
  });
}

/** Everything recorded since the page loaded. */
function recorded(page: Page): Promise<Recorded> {
  return page.evaluate(
    () => (window as unknown as { recorded: Recorded }).recorded,
  );
}

async function setResults(
  page: Page,
  results: Partial<Pick<Recorded, "shareError" | "copyFails">>,
) {
  await page.evaluate(
    (next) =>
      Object.assign(
        (window as unknown as { recorded: Recorded }).recorded,
        next,
      ),
    results,
  );
}

const shareLinkButton = (page: Page) =>
  page.getByRole("button", { name: "Share this link" });

/** Creates a group with Aung and Bo Bo; stays on its page, notice shown. */
async function createGroup(page: Page, name: string): Promise<string> {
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
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  return page.url();
}

async function addCoffee(page: Page) {
  const add = await openDialog(page, addExpenseOpener(page), "Add expense");
  await add.getByLabel("Amount (MMK)").fill("6,000");
  await add.getByLabel("Description (optional)").fill("Coffee");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
  await steppedBack(page);
}

/**
 * Share summary's preview bubble. By its tag: it has no role or label, and
 * the tests need its whole text to compare with what was shared.
 */
const summaryPreview = (summary: Locator) => summary.locator("pre");

const openMenu = (page: Page, name: string) =>
  openDialog(page, page.getByRole("button", { name: "Group menu" }), name);

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the share icon sends the plain link, Share… the previewed text; nothing is copied", async ({
    page,
  }) => {
    await recordShares(page);
    const link = await createGroup(page, "E2E share");

    // The top bar's icon.
    await waitForHydration(shareLinkButton(page));
    await shareLinkButton(page).click();
    await expect
      .poll(async () => (await recorded(page)).shares)
      .toEqual([{ url: link }]);
    expect((await recorded(page)).copies).toEqual([]);

    // The ⋯ sheet's field; the sheet stays open under the share menu.
    await addCoffee(page);
    await page.goto(link);
    const menu = await openMenu(page, "E2E share");
    await menu.getByRole("button", { name: "Share this link" }).click();
    await expect
      .poll(async () => (await recorded(page)).shares)
      .toEqual([{ url: link }]);
    await expect(menu).toBeVisible();

    // Share summary, two of its choices: exactly the preview.
    await menu.getByRole("button", { name: "Share summary" }).click();
    const summary = page.getByRole("dialog", { name: "Share summary" });
    const preview = summaryPreview(summary);
    await expect(preview).toContainText("COFFEE · ");
    const expenseText = await preview.textContent();
    await summary.getByRole("button", { name: "Share…" }).click();
    await summary.getByRole("radio", { name: "Who pays" }).check();
    await expect(preview).toContainText("who pays whom");
    const balanceText = await preview.textContent();
    await summary.getByRole("button", { name: "Share…" }).click();
    await expect
      .poll(async () => (await recorded(page)).shares)
      .toEqual([{ url: link }, { text: expenseText }, { text: balanceText }]);
    expect(balanceText).toContain(link);

    // A share that worked copies nothing (so no "copied" toast either).
    expect((await recorded(page)).copies).toEqual([]);
  });

  test("the top bar's share icon works on every tab; without a share menu it copies, or shows the link", async ({
    page,
  }) => {
    await recordShares(page);
    const link = await createGroup(page, "E2E bar share");
    await waitForHydration(shareLinkButton(page));
    const pill = (await shareLinkButton(page).boundingBox())!;
    expect([pill.width, pill.height]).toEqual([44, 44]);
    await openTab(page, "Activity");
    await shareLinkButton(page).click();
    await expect
      .poll(async () => (await recorded(page)).shares)
      .toEqual([{ url: link }]);
    // Closed by the user: nothing is copied.
    await setResults(page, { shareError: "AbortError" });
    await shareLinkButton(page).click();
    await expect
      .poll(async () => (await recorded(page)).shares)
      .toHaveLength(2);
    expect((await recorded(page)).copies).toEqual([]);

    // A browser without one (some in-app browsers).
    await page.addInitScript(() => {
      Reflect.deleteProperty(Navigator.prototype, "share");
    });
    await page.goto(link);
    await waitForHydration(shareLinkButton(page));
    await shareLinkButton(page).click();
    await expect(toast(page)).toHaveText("Link copied");
    expect((await recorded(page)).copies).toEqual([link]);

    await setResults(page, { copyFails: true });
    await shareLinkButton(page).click();
    const byHand = page.getByRole("dialog", { name: "Share link" });
    await expect(byHand.getByLabel("Share link")).toHaveValue(link);
    // Turned sideways the bar goes; its dialog must not.
    await page.setViewportSize({ width: 812, height: 375 });
    await expect(byHand).toBeVisible();
  });

  test("closing the share menu does nothing; a refused share copies instead", async ({
    page,
  }) => {
    await recordShares(page);
    const link = await createGroup(page, "E2E share refused");
    await addCoffee(page);
    await page.goto(link);
    const menu = await openMenu(page, "E2E share refused");
    const share = menu.getByRole("button", { name: "Share this link" });
    const byHand = menu.getByText("Select the link and copy it");

    // Refused, and the clipboard refuses too: the link to copy by hand.
    await setResults(page, { shareError: "NotAllowedError", copyFails: true });
    await share.click();
    await expect(byHand).toBeVisible();

    // The user closes the share menu: the old text goes, nothing is copied.
    await setResults(page, { shareError: "AbortError", copyFails: false });
    await share.click();
    await expect(byHand).toHaveCount(0);
    await expect
      .poll(async () => (await recorded(page)).shares)
      .toHaveLength(2);
    expect((await recorded(page)).copies).toEqual([link]);

    // Refused: copied, with the usual toast.
    await setResults(page, { shareError: "NotAllowedError" });
    await share.click();
    await expect(toast(page)).toHaveText("Link copied");
    expect((await recorded(page)).copies).toEqual([link, link]);

    // The same in Share summary.
    await menu.getByRole("button", { name: "Share summary" }).click();
    const summary = page.getByRole("dialog", { name: "Share summary" });
    const text = await summaryPreview(summary).textContent();
    await summary.getByRole("button", { name: "Share…" }).click();
    await expect(toast(page)).toHaveText("Summary copied");
    expect((await recorded(page)).copies).toEqual([link, link, text]);
  });

  test("no share icon in Delete group?, nor in any dialog without a share menu", async ({
    page,
  }) => {
    await recordShares(page);
    const link = await createGroup(page, "E2E no share");
    await addCoffee(page);
    await page.goto(link);
    const menu = await openMenu(page, "E2E no share");
    await menu.getByRole("button", { name: "Settings" }).click();
    await page
      .getByRole("dialog", { name: "Edit group" })
      .getByRole("button", { name: "Delete group…" })
      .click();
    const confirm = page.getByRole("dialog", { name: "Delete group?" });
    await expect(
      confirm.getByRole("button", { name: "Copy link" }),
    ).toBeVisible();
    await expect(
      confirm.getByRole("button", { name: "Share this link" }),
    ).toHaveCount(0);

    // A browser without one (plain http, some in-app browsers).
    await page.addInitScript(() => {
      Reflect.deleteProperty(Navigator.prototype, "share");
    });
    await page.goto(link);
    expect(await page.evaluate(() => typeof navigator.share)).toBe("undefined");
    await openMenu(page, "E2E no share");
    await expect(menu.getByRole("button", { name: "Copy link" })).toBeVisible();
    await expect(
      menu.getByRole("button", { name: "Share this link" }),
    ).toHaveCount(0);
    await menu.getByRole("button", { name: "Share summary" }).click();
    const summary = page.getByRole("dialog", { name: "Share summary" });
    await expect(
      summary.getByRole("button", { name: "Copy text" }),
    ).toBeVisible();
    await expect(summary.getByRole("button", { name: "Share…" })).toHaveCount(
      0,
    );
  });
});

test("desktop copies only; the share buttons follow the width", async ({
  page,
}) => {
  await recordShares(page);
  await createGroup(page, "E2E share width");
  const copy = page
    .getByRole("main")
    .getByRole("region", { name: "Share this group" })
    .getByRole("button", { name: "Copy link" });
  await waitForHydration(copy);
  await expect(shareLinkButton(page)).toHaveCount(0);

  await page.setViewportSize({ width: 767, height: 812 });
  await expect(shareLinkButton(page)).toBeVisible();
  // The one in the ⋯ sheet's field follows the width by script, not by CSS.
  const menu = await openMenu(page, "E2E share width");
  const inField = menu.getByRole("button", { name: "Share this link" });
  await expect(inField).toBeVisible();
  await page.setViewportSize({ width: 768, height: 812 });
  await expect(menu).toBeVisible();
  await expect(inField).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await steppedBack(page);
  await expect(shareLinkButton(page)).toHaveCount(0);
  await expect(copy).toBeVisible();

  // Share summary asks on its own.
  await page.setViewportSize({ width: 1280, height: 812 });
  await addCoffee(page);
  const summary = await openDialog(
    page,
    page.getByRole("button", { name: "Share summary" }),
    "Share summary",
  );
  await expect(
    summary.getByRole("button", { name: "Copy text" }),
  ).toBeVisible();
  await expect(summary.getByRole("button", { name: "Share…" })).toHaveCount(0);
});
