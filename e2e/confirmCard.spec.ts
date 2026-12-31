import { expect, test, type Page } from "@playwright/test";
import { markPaid, openDialog, openTab, waitForHydration } from "./helpers";

test.describe.configure({ mode: "parallel" });

/** A new group's Edit group dialog, turned into its Delete group? card. */
async function openConfirm(page: Page) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E confirm card");
  await box.fill("Aung");
  await box.press("Enter");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  const edit = page.getByRole("button", { name: "Edit group" });
  const menu = page.getByRole("button", { name: "Group menu" });
  await waitForHydration(edit.or(menu).filter({ visible: true }).first());
  if (await menu.isVisible()) {
    await menu.click();
    await page.getByRole("button", { name: "Settings" }).click();
  } else await edit.click();
  const sheet = page.getByRole("dialog", { name: "Edit group" });
  const sheetBox = (await sheet.boundingBox())!;
  await sheet.getByRole("button", { name: "Delete group…" }).click();
  const card = page.getByRole("dialog", { name: "Delete group?" });
  await expect(card).toBeVisible();
  return { sheet, sheetBox, card };
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [1024, 768],
]) {
  test(`a confirmation is a card in the middle, its two buttons side by side, at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const { sheet, sheetBox, card } = await openConfirm(page);
    const box = (await card.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(320);
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0);
    expect(box.y + box.height / 2).toBeCloseTo(height / 2, 0);
    await expect(card.getByRole("button", { name: "Close" })).toHaveCount(0);

    const cancel = card.getByRole("button", { name: "Cancel" });
    const remove = card.getByRole("button", { name: "Delete", exact: true });
    await expect(cancel).toBeInViewport({ ratio: 1 });
    const [left, right] = [
      (await cancel.boundingBox())!,
      (await remove.boundingBox())!,
    ];
    expect(right.y).toBe(left.y);
    expect(right.x).toBeGreaterThan(left.x + left.width);
    expect(right.width).toBeCloseTo(left.width, 0);
    // Pressed by mistake, Delete… leaves the finger or Enter on the safe one.
    await expect(cancel).toBeFocused();

    // Cancel goes back to the dialog it came from, as it was.
    await cancel.click();
    await expect(sheet).toBeVisible();
    expect(await sheet.boundingBox()).toEqual(sheetBox);
  });
}

test("a swipe down does not close a confirmation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { card } = await openConfirm(page);
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 250, { steps: 5 });
  await page.mouse.up();
  await expect(card).toBeVisible();
  expect(await card.boundingBox()).toEqual(box);
});

test("closed with Esc it fades as the card it is, and the next open starts on the first view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { sheet, card } = await openConfirm(page);
  const middle = 844 / 2;
  // Every frame until it is gone: it never turns into the sheet on its way.
  await page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>("dialog[open]")!;
    const frames: { middle: number; confirm: boolean }[] = [];
    dialog.addEventListener("close", function frame() {
      const box = dialog.getBoundingClientRect();
      if (box.height === 0) {
        Object.assign(window, { cardFrames: frames });
        return;
      }
      frames.push({
        middle: box.y + box.height / 2,
        confirm: "confirm" in dialog.dataset,
      });
      requestAnimationFrame(frame);
    });
  });
  await page.keyboard.press("Escape");
  const frames = await (
    await page.waitForFunction(
      () =>
        (
          window as unknown as {
            cardFrames?: { middle: number; confirm: boolean }[];
          }
        ).cardFrames,
    )
  ).jsonValue();
  if (!frames) throw new Error("no frames");
  expect(frames.length).toBeGreaterThan(1);
  for (const frame of frames) {
    expect(frame.confirm).toBe(true);
    expect(frame.middle).toBeCloseTo(middle, 0);
  }
  await expect(card).toBeHidden();

  await page.getByRole("button", { name: "Group menu" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(sheet).toBeVisible();
});

test("Undo payment: a double tap on the row's Undo only asks; Cancel closes it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E undo double tap");
  for (const name of ["Aung", "Bo"]) {
    await box.fill(name);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  const add = await openDialog(
    page,
    page.getByRole("button", { name: "Add expense" }).first(),
    "Add expense",
  );
  await add.getByLabel(/^Amount/).fill("10");
  await add
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung" })
    .check();
  await add.getByRole("button", { name: "Add expense" }).click();
  await expect(add).toBeHidden();
  await markPaid(
    page.getByRole("button", { name: /^Mark (as )?paid/ }).first(),
  );

  const payments = await openTab(page, "Payments");
  const row = payments.getByRole("button", { name: /^Undo payment: / });
  const card = await openDialog(page, row, "Undo payment?");
  // By type: the payment's toast, with an Undo of its own, is in the dialog.
  const undo = card.locator('button[type="submit"]');

  // Lower on the page, as a payment further down the list: the card's Undo
  // comes under the row's.
  const at = (await row.boundingBox())!;
  const above = (await undo.boundingBox())!;
  await card.getByRole("button", { name: "Cancel" }).click();
  await expect(card).toBeHidden();
  await payments.evaluate((panel, down) => {
    panel.style.paddingTop = `${down}px`;
  }, above.y - at.y);
  const moved = (await row.boundingBox())!;
  const x = moved.x + 8;
  const y = moved.y + moved.height / 2;

  await page.mouse.click(x, y);
  await expect(card).toBeVisible();
  const under = (await undo.boundingBox())!;
  expect(under.x + under.width).toBeGreaterThan(x);
  expect(Math.abs(under.y + under.height / 2 - y)).toBeLessThan(10);
  await page.mouse.click(x, y);
  await expect(undo).toBeEnabled();
  await expect(card).toBeVisible();
  await expect(payments.getByRole("listitem")).toHaveCount(1);

  // The keyboard is never a double tap.
  await undo.press("Enter");
  await expect(payments).toContainText("No payments recorded yet.");
});
