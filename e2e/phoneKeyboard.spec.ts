import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  openTab,
  waitForHydration,
} from "./helpers";

// Found on the user's iPhone (2026-12-24): the on-screen keyboard covered the
// split fields of Add expense, and a tab's panel got a focus ring after a
// dialog closed. Chromium has neither the keyboard nor Safari's focus rule, so
// both are imitated here (openKeyboard, focusLikeSafari).
test.describe.configure({ mode: "parallel" });

const PHONE = { width: 375, height: 812 };
// About an iPhone's keyboard with its bar.
const KEYBOARD = 380;
const NAMES = ["Aung", "Bo Bo", "Chit", "Daw Mya", "Ei Ei", "Hla", "Khin"];

test.use({ viewport: PHONE });

async function createGroup(page: Page, name: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill(name);
  for (const member of NAMES) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
}

type FakeViewport = { height: number; offsetTop: number };

/**
 * Lets the test set what window.visualViewport reports. Like a real phone's
 * keyboard, that leaves the page's own size as it was. Call before goto.
 */
async function fakeVisualViewport(page: Page) {
  await page.addInitScript(() => {
    const viewport = Object.assign(new EventTarget(), {
      width: window.innerWidth,
      height: window.innerHeight,
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      pageLeft: 0,
      scale: 1,
    });
    Object.defineProperty(window, "visualViewport", { value: viewport });
  });
}

async function setVisible(page: Page, visible: FakeViewport) {
  await page.evaluate((next) => {
    Object.assign(window.visualViewport!, next);
    window.visualViewport!.dispatchEvent(new Event("resize"));
  }, visible);
}

const openKeyboard = (page: Page, offsetTop = 0) =>
  setVisible(page, { height: PHONE.height - KEYBOARD, offsetTop });
const closeKeyboard = (page: Page) =>
  setVisible(page, { height: PHONE.height, offsetTop: 0 });

async function edges(target: Locator) {
  const box = (await target.boundingBox())!;
  return { top: box.y, bottom: box.y + box.height };
}

for (const [split, list] of [
  ["Shares", "Shares"],
  ["Exact amounts", "Exact amounts"],
] as const) {
  test(`${split}: the field being typed in stays above the phone's keyboard`, async ({
    page,
  }) => {
    await fakeVisualViewport(page);
    await createGroup(page, `E2E keyboard ${split}`);
    const dialog = await openDialog(
      page,
      addExpenseOpener(page),
      "Add expense",
    );
    const atRest = await edges(dialog);
    await dialog.getByRole("radio", { name: split }).check();
    const last = dialog
      .getByRole("group", { name: list })
      .getByRole("textbox", { name: "Khin", exact: true });
    await last.focus();

    // Safari may also have moved the visible part down the page a little.
    for (const offsetTop of [0, 60, 300]) {
      await openKeyboard(page, offsetTop);
      const visibleBottom = offsetTop + PHONE.height - KEYBOARD;
      await expect
        .poll(async () => (await edges(dialog)).bottom)
        .toBeLessThanOrEqual(visibleBottom);
      expect((await edges(dialog)).top).toBeGreaterThanOrEqual(offsetTop);

      const save = await edges(
        dialog.getByRole("button", { name: "Add expense" }),
      );
      expect(save.bottom).toBeLessThanOrEqual(visibleBottom);
      const field = await edges(last);
      const title = await edges(
        dialog.getByRole("heading", { name: "Add expense" }),
      );
      expect(field.top).toBeGreaterThanOrEqual(title.bottom);
      expect(field.bottom).toBeLessThanOrEqual(save.top);
    }
    await expect(last).toBeFocused();

    // The user's own scroll stays when only the visible part moves.
    const body = dialog.locator("[data-modal-body]");
    await body.evaluate((element) => (element.scrollTop = 0));
    await openKeyboard(page, 40);
    expect(await body.evaluate((element) => element.scrollTop)).toBe(0);

    // Keyboard down: the sheet is back at the bottom of the screen.
    await closeKeyboard(page);
    await expect
      .poll(async () => (await edges(dialog)).bottom)
      .toBeCloseTo(atRest.bottom, 0);
  });
}

/**
 * Safari does not focus a tapped button: the nearest focusable parent, here
 * the tab's panel, takes the focus, and gets it back when the dialog closes.
 */
async function focusLikeSafari(page: Page) {
  await page.evaluate(() => {
    document.addEventListener(
      "mousedown",
      (event) => {
        const button = (event.target as Element).closest("button");
        const panel =
          !button?.closest("dialog") &&
          button?.closest<HTMLElement>("[role=tabpanel]");
        if (!panel) return;
        event.preventDefault();
        panel.focus();
      },
      true,
    );
  });
}

const outline = (target: Locator) =>
  target.evaluate((element) => getComputedStyle(element).outlineStyle);

test("a tab's panel shows no focus ring when a tapped dialog closes, and one when Tab reaches it", async ({
  page,
}) => {
  await createGroup(page, "E2E panel ring");
  const members = await openTab(page, "Members");
  const add = members.getByRole("button", { name: "Add member" });
  await openDialog(page, add, "Add member");
  await page.keyboard.press("Escape");

  await focusLikeSafari(page);
  const dialog = await openDialog(page, add, "Add member");
  await dialog.getByLabel("Member name").pressSequentially("Nilar");
  // The phone keyboard's Go key.
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(members).toBeFocused();
  expect(await outline(members)).toBe("none");

  // By keyboard the ring shows where the focus is, also after a switch to
  // another window and back (Alt goes down, the focus leaves and returns).
  await page.getByRole("tab", { name: "Members" }).focus();
  await page.keyboard.press("Tab");
  await expect(members).toBeFocused();
  expect(await outline(members)).toBe("solid");
  await page.keyboard.press("Alt");
  await members.evaluate((panel) => {
    panel.blur();
    panel.focus();
  });
  expect(await outline(members)).toBe("solid");
});
