import { expect, test, type Locator, type Page } from "@playwright/test";
import { openDialog, waitForHydration } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test.describe.configure({ mode: "parallel" });

/** A group with `expenses` 10.00 dinners paid by Aung, open on Expenses. */
async function openGroup(page: Page, expenses: number) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E pull up");
  for (const name of ["Aung", "Bo"]) {
    await box.fill(name);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  for (let i = 1; i <= expenses; i++) {
    const add = await openDialog(
      page,
      page
        .getByRole("button", { name: "Add expense" })
        .filter({ visible: true })
        .first(),
      "Add expense",
    );
    await add.getByLabel(/^Amount/).fill("10");
    await add.getByLabel(/^Description/).fill(`Dinner ${i}`);
    await add
      .getByRole("radiogroup", { name: "Paid by" })
      .getByRole("radio", { name: "Aung" })
      .check();
    await add.getByRole("button", { name: "Add expense" }).click();
    await expect(add).toBeHidden();
  }
}

/** Aung's own details from the You get back card: long with 4 expenses. */
async function openDetails(page: Page) {
  await page.getByRole("button", { name: "Aung", exact: true }).click();
  return openDialog(
    page,
    page.getByRole("button", { name: /^You get back/ }),
    "Aung (you)",
  );
}

/** A real finger (touch events and pointer events), `hold` before it lets go. */
async function finger(page: Page, from: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y === undefined ? [] : [{ x: from.x, y }],
    });
  let at = from.y;
  await send("touchStart", at);
  return {
    async by(dy: number) {
      const steps = 8;
      const start = at;
      for (let i = 1; i <= steps; i++) {
        at = start + (dy * i) / steps;
        await send("touchMove", at);
      }
    },
    up: () => send("touchEnd"),
  };
}

const boxOf = async (sheet: Locator) => (await sheet.boundingBox())!;
const HALF = 844 * 0.56;

async function expectHalf(sheet: Locator) {
  await expect
    .poll(async () => (await boxOf(sheet)).height)
    .toBeCloseTo(HALF, 0);
  // At rest: 8px over the bottom edge, not still sliding in.
  await expect
    .poll(async () => (await boxOf(sheet)).y)
    .toBeCloseTo(844 - 8 - HALF, 0);
  expect(await boxOf(sheet)).toMatchObject({ x: 8, width: 374 });
}

async function expectFull(sheet: Locator) {
  await expect
    .poll(() => boxOf(sheet))
    .toEqual({ x: 0, y: 10, width: 390, height: 834 });
}

test("a long sheet opens at half, follows the finger up to full and back to half, then closes", async ({
  page,
}) => {
  await openGroup(page, 4);
  const sheet = await openDetails(page);
  await expectHalf(sheet);
  await expect(sheet.getByRole("button", { name: "Not you?" })).toBeInViewport({
    ratio: 1,
  });
  const { y: halfTop } = await boxOf(sheet);

  // From its middle, not only the handle: the top stays under the finger.
  const up = await finger(page, { x: 200, y: 700 });
  await up.by(-10);
  const held = (await boxOf(sheet)).y;
  await up.by(-150);
  expect((await boxOf(sheet)).y).toBeCloseTo(held - 150, 0);
  await up.by(-100);
  await up.up();
  await expectFull(sheet);

  // The title row pulls it down; at half it stays.
  const down = await finger(page, { x: 100, y: 50 });
  await down.by(200);
  expect((await boxOf(sheet)).y).toBeCloseTo(210, 0);
  await down.up();
  await expectHalf(sheet);
  expect((await boxOf(sheet)).y).toBeCloseTo(halfTop, 0);

  // Further down it closes, and the page lightens on the way.
  const dim = () =>
    sheet.evaluate((el) => Number(getComputedStyle(el, "::backdrop").opacity));
  expect(await dim()).toBe(1);
  const away = await finger(page, { x: 200, y: 600 });
  await away.by(200);
  expect(await dim()).toBeLessThan(0.8);
  await away.up();
  await expect(sheet).toBeHidden();

  // It opens at half again, at rest.
  await openDialog(
    page,
    page.getByRole("button", { name: /^You get back/ }),
    "Aung (you)",
  );
  await expectHalf(sheet);
  expect(await dim()).toBe(1);
});

test("at full the body scrolls; from its top a pull down brings the sheet back to half", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await openGroup(page, 4);
  const sheet = await openDetails(page);
  const height = async () => (await boxOf(sheet)).height;
  await expect.poll(height).toBeCloseTo(336, 0);
  const up = await finger(page, { x: 200, y: 450 });
  await up.by(-200);
  await up.up();
  await expect.poll(height).toBe(590);

  const body = sheet.locator("[data-modal-body]");
  const scrolled = () => body.evaluate((el) => el.scrollTop);
  expect(await scrolled()).toBe(0);
  const read = await finger(page, { x: 200, y: 400 });
  await read.by(-120);
  await read.up();
  await expect.poll(scrolled).toBeGreaterThan(50);
  expect(await height()).toBe(590);

  // Scrolled, a pull down scrolls back and moves nothing.
  const back = await finger(page, { x: 200, y: 200 });
  await back.by(300);
  await back.up();
  await expect.poll(scrolled).toBe(0);
  expect(await height()).toBe(590);

  const down = await finger(page, { x: 200, y: 200 });
  await down.by(180);
  await down.up();
  await expect.poll(height).toBeCloseTo(336, 0);
});

test("a tap on the half sheet still presses; its rows scroll with the wheel", async ({
  page,
}) => {
  await openGroup(page, 5);
  const sheet = await openDetails(page);
  await expectHalf(sheet);
  const body = sheet.locator("[data-modal-body]");
  await page.mouse.move(200, 600);
  await page.mouse.wheel(0, 2000);
  const showAll = sheet.getByRole("button", { name: "Show all 5" });
  await expect(showAll).toBeInViewport({ ratio: 0.9 });
  expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await showAll.tap();
  await expect(sheet.getByText("Dinner 1")).toBeVisible();
  await expectHalf(sheet);
});

test("short sheets and forms keep their content's height, and an upward pull does nothing", async ({
  page,
}) => {
  await openGroup(page, 1);
  const row = page.getByRole("button", { name: /^Dinner 1/ });
  const sheet = await openDialog(page, row, "Dinner 1");
  const rest = await boxOf(sheet);
  await expect(sheet).not.toHaveAttribute("data-level");
  const up = await finger(page, { x: 100, y: rest.y + 30 });
  await up.by(-200);
  await up.up();
  expect(await boxOf(sheet)).toEqual(rest);
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 640 });
  const add = await openDialog(
    page,
    page
      .getByRole("button", { name: "Add expense" })
      .filter({ visible: true })
      .first(),
    "Add expense",
  );
  await expect(add).not.toHaveAttribute("data-level");
  await expect(add.getByRole("button", { name: "Add expense" })).toBeInViewport(
    { ratio: 1 },
  );
});

test("on desktop a long dialog has no levels", async ({ page }) => {
  await openGroup(page, 4);
  await page.setViewportSize({ width: 1024, height: 600 });
  const sheet = await openDetails(page);
  await expect(sheet).not.toHaveAttribute("data-level");
  expect((await boxOf(sheet)).height).toBeGreaterThan(400);
});

test("closed at full, it slides in at half the next time", async ({ page }) => {
  await openGroup(page, 4);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const sheet = await openDetails(page);
  await expectHalf(sheet);
  const up = await finger(page, { x: 200, y: 700 });
  await up.by(-250);
  await up.up();
  await expectFull(sheet);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  // Its height in every frame from the first it is open in.
  await page.evaluate(() => {
    const heights: number[] = [];
    Object.assign(window, { sheetHeights: heights });
    const frame = () => {
      const open = document.querySelector<HTMLElement>("dialog[open]");
      if (open) heights.push(open.offsetHeight);
      if (heights.length < 15) requestAnimationFrame(frame);
    };
    frame();
  });
  await page.getByRole("button", { name: /^You get back/ }).click();
  const heights = () =>
    page.evaluate(
      () => (window as unknown as { sheetHeights: number[] }).sheetHeights,
    );
  await expect.poll(async () => (await heights()).length).toBe(15);
  expect(Math.max(...(await heights()))).toBeLessThan(HALF + 1);
});
