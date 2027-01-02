import { expect, test, type Page } from "@playwright/test";
import { waitForHydration } from "./helpers";

// The other tests run with "Reduce motion" (playwright.config.ts).
test.use({
  viewport: { width: 440, height: 894 },
  contextOptions: { reducedMotion: "no-preference" },
});
test.describe.configure({ mode: "parallel" });

async function openGroup(page: Page) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E motion");
  for (const member of ["Aung", "Su"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  const menu = page.getByRole("button", { name: "Group menu" });
  await waitForHydration(menu);
  // From here on, every frame's top of the sheet, null when it is not drawn.
  await page.evaluate(() => {
    const tops: (number | null)[] = [];
    Object.assign(window, { sheetTops: tops });
    const sheet = () =>
      [...document.querySelectorAll("dialog.modal")].find(
        (d) => d.getClientRects().length > 0,
      );
    const frame = () => {
      tops.push(sheet()?.getBoundingClientRect().top ?? null);
      requestAnimationFrame(frame);
    };
    frame();
  });
  return menu;
}

/** The tops seen since the last call. */
const takeTops = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { sheetTops: (number | null)[] }).sheetTops.splice(0),
  );

// Not by role: a closing sheet is still drawn, but no longer [open].
const sheet = (page: Page) => page.locator("dialog[open]");

async function settled(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) => a instanceof CSSTransition && a.playState !== "finished",
            ).length,
      ),
    )
    .toBe(0);
}

test("the sheet slides in, and out after it is closed", async ({ page }) => {
  const menu = await openGroup(page);
  await takeTops(page);
  await menu.click();
  await expect(sheet(page)).toBeVisible();
  await settled(page);
  const rest = (await sheet(page).boundingBox())!.y;
  const coming = (await takeTops(page)).filter((top) => top !== null);
  expect(Math.max(...coming)).toBeGreaterThan(rest + 40);
  expect(coming.at(-1)).toBeCloseTo(rest, 0);

  // Closed for the page at once: the focus is back while it still slides.
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(menu).toBeFocused();
  await settled(page);
  const going = (await takeTops(page)).filter((top) => top !== null);
  expect(Math.max(...going)).toBeGreaterThan(rest + 40);
  await expect.poll(async () => (await takeTops(page)).at(-1)).toBeNull();
});

test("a swipe closes from where the finger left it; a short one glides back", async ({
  page,
}) => {
  const menu = await openGroup(page);
  await menu.click();
  await settled(page);
  const box = (await sheet(page).boundingBox())!;
  const x = box.x + 60;
  const y = box.y + 30;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 30, { steps: 3 });
  // Under the finger, not behind it.
  expect((await sheet(page).boundingBox())!.y).toBeCloseTo(box.y + 30, 0);
  await takeTops(page);
  await page.mouse.up();
  await settled(page);
  const back = (await takeTops(page)).map((top) => top! - box.y);
  expect(back.some((off) => off > 1 && off < 29)).toBe(true);
  expect(back.at(-1)).toBeCloseTo(0, 0);

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 200, { steps: 5 });
  await takeTops(page);
  await page.mouse.up();
  await expect(sheet(page)).toHaveCount(0);
  await settled(page);
  const out = (await takeTops(page)).filter((top) => top !== null);
  // It never jumps back up first.
  expect(Math.min(...out)).toBeGreaterThanOrEqual(box.y + 199);
});

test("Reduce motion: the sheet is there, and gone, at once", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const menu = await openGroup(page);
  await menu.click();
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  const tops = (await takeTops(page)).filter((top) => top !== null);
  expect(new Set(tops).size).toBe(1);
});

test("a toast inside a dialog keeps to the window, not to the glass", async ({
  page,
}) => {
  const menu = await openGroup(page);
  await menu.click();
  await settled(page);
  const toast = sheet(page).locator("[data-toast-region]");
  await expect(toast).toHaveCount(1);
  expect((await toast.boundingBox())!.x).toBe(12);
});

test("the ground is glass, solid with Reduce transparency", async ({
  page,
}) => {
  const menu = await openGroup(page);
  await menu.click();
  await settled(page);
  const ground = () =>
    sheet(page).evaluate((el) => {
      const glass = getComputedStyle(el, "::before");
      return {
        solid: getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)",
        blur: glass.content !== "none" && glass.backdropFilter !== "none",
      };
    });
  expect(await ground()).toEqual({ solid: false, blur: true });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await expect.poll(ground).toEqual({ solid: true, blur: false });
});

test("on a low desktop window all of a dialog can be scrolled to, on the glass", async ({
  page,
}) => {
  await openGroup(page);
  await page.setViewportSize({ width: 1024, height: 400 });
  await page.getByRole("button", { name: "Add expense" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add expense" });
  await settled(page);
  // The body's last line: the buttons under it always show.
  const last = dialog.getByText("Split equally between everyone checked.");
  await expect(last).not.toBeInViewport();
  const box = (await dialog.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 200);
  await page.mouse.wheel(0, 2000);
  await expect(last).toBeInViewport({ ratio: 1 });
  // The dialog itself did not scroll, or its glass would have moved away.
  expect(await dialog.evaluate((el) => el.scrollTop)).toBe(0);
});

test("opened again while it still slides out, the sheet comes back to rest", async ({
  page,
}) => {
  const menu = await openGroup(page);
  await menu.click();
  await settled(page);
  const rest = (await sheet(page).boundingBox())!.y;
  await takeTops(page);
  // Pressed again in the first frame that shows the closed sheet on its way.
  await page.evaluate((from) => {
    const dialog = document.querySelector("dialog[open]")!;
    const button = document.querySelector<HTMLElement>(
      '[aria-label="Group menu"]',
    )!;
    const frame = () => {
      if (dialog.getBoundingClientRect().top > from + 20) {
        button.click();
        document.body.dataset.pressedAgain = "";
      } else requestAnimationFrame(frame);
    };
    dialog.addEventListener("close", frame, { once: true });
  }, rest);
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).toHaveAttribute("data-pressed-again");
  await expect(sheet(page)).toHaveCount(1);
  await settled(page);
  expect((await sheet(page).boundingBox())!.y).toBeCloseTo(rest, 0);
  // It turned round on its way: it was never gone.
  expect(await takeTops(page)).not.toContain(null);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
});

test("closed over the keyboard, the sheet does not come in from there next time", async ({
  page,
}) => {
  const menu = await openGroup(page);
  await menu.click();
  await settled(page);
  const box = (await sheet(page).boundingBox())!;
  const handle = await sheet(page).elementHandle();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await settled(page);
  // What useKeyboardRoom leaves on it.
  await handle!.evaluate((el) =>
    (el as HTMLElement).style.setProperty("--sheet-bottom", "400px"),
  );
  await takeTops(page);
  await menu.click();
  await settled(page);
  const tops = (await takeTops(page)).filter((top) => top !== null);
  // It starts its own height, the 8px gap and 1rem lower than it rests.
  expect(Math.max(...tops)).toBeLessThanOrEqual(box.y + box.height + 25);
});

test("on desktop a dialog fades in and out", async ({ page }) => {
  await openGroup(page);
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { fades: seen });
    document.addEventListener("transitionend", (event) => {
      const el = event.target;
      if (!(el instanceof HTMLDialogElement) || event.pseudoElement) return;
      if (event.propertyName === "opacity")
        seen.push(getComputedStyle(el).opacity);
    });
  });
  await page.getByRole("button", { name: "Add expense" }).first().click();
  const fades = () =>
    page.evaluate(() => (window as unknown as { fades: string[] }).fades);
  await expect.poll(fades).toEqual(["1"]);
  await page.keyboard.press("Escape");
  await expect.poll(fades).toEqual(["1", "0"]);
});
