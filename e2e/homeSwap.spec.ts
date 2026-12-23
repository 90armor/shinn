import { expect, test, type Page } from "@playwright/test";

/*
 * Home's first visit: the example group swaps with the three steps. What may
 * start the swap, and that it comes once, is unit-tested (swapOnce.test.ts);
 * here is what only a browser has: scrolling, focus, visibility, the media
 * query, and Next keeping a left page mounted.
 */

/** Longer than the wait before the swap (SWAP_AFTER_MS, 6 s). */
const PAST_THE_WAIT_MS = 7_000;

/** The dots, named after what they show next. */
const toSteps = (page: Page) =>
  page.getByRole("button", { name: "Show how it works" });
const toExample = (page: Page) =>
  page.getByRole("button", { name: "Show the example" });

const example = (page: Page) =>
  page.getByRole("heading", { name: "Bagan trip" });
const steps = (page: Page) =>
  page.getByRole("heading", { name: "How it works" });

/**
 * Resolves once the page's own IntersectionObserver has reported too: ours is
 * made later and reports in the same or a later frame, and a frame more lets
 * a scroll that has begun show.
 */
async function observersReported(page: Page) {
  await example(page).evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        new IntersectionObserver((_, observer) => {
          observer.disconnect();
          resolve();
        }).observe(element);
      }),
  );
}

/** Lets the wait pass, and again, then checks that the example still shows. */
async function expectNoSwap(page: Page) {
  await observersReported(page);
  // The wait ends inside runFor; a swap would then scroll in real time, so
  // look for it for a while instead of once.
  await page.clock.runFor(PAST_THE_WAIT_MS);
  await expect(
    expect(toExample(page)).toBeVisible({ timeout: 1_500 }),
  ).rejects.toThrow();
  await expect(toSteps(page)).toBeVisible();
  await expect(example(page)).toBeInViewport();
}

/** Lets time pass until it has swapped (the wait starts at a real frame). */
async function expectSwap(page: Page) {
  await expect(async () => {
    await page.clock.runFor(PAST_THE_WAIT_MS);
    await expect(toExample(page)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(steps(page)).toBeInViewport();
  await expect(example(page)).not.toBeInViewport();
}

async function setTabShown(page: Page, shown: boolean) {
  await page.evaluate(
    (state) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => state,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    },
    shown ? "visible" : "hidden",
  );
}

async function openHome(page: Page) {
  await page.goto("/");
  await expect(toSteps(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.clock.install();
});

test("untouched, the example swaps to the steps once, and not again after About and back", async ({
  page,
}) => {
  await openHome(page);
  await expect(example(page)).toBeInViewport();
  await expect(steps(page)).not.toBeInViewport();
  await expectSwap(page);

  await toExample(page).click();
  await expect(toSteps(page)).toBeVisible();
  await expectNoSwap(page);

  const main = page.getByRole("main");
  await main.getByRole("link", { name: "About and privacy" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.goBack();
  await expect(toSteps(page)).toBeVisible();
  await expectNoSwap(page);
});

test("a page left before the swap still swaps after coming back", async ({
  page,
}) => {
  await openHome(page);
  await observersReported(page);
  const main = page.getByRole("main");
  await main.getByRole("link", { name: "About and privacy" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.goBack();
  await expect(toSteps(page)).toBeVisible();
  await expectSwap(page);
});

for (const [touch, act] of [
  ["keyboard focus", (page: Page) => toSteps(page).focus()],
  // The event alone: a real click also focuses the row, which stops it too.
  [
    "a press on the card",
    (page: Page) => example(page).dispatchEvent("pointerdown"),
  ],
  [
    "the mouse wheel over it",
    async (page: Page) => {
      await example(page).hover();
      await page.mouse.wheel(0, 1);
    },
  ],
  // As a screen reader does when it moves to the other card.
  [
    "a scroll with no press",
    async (page: Page) => {
      await steps(page).evaluate((element) => element.scrollIntoView());
      await expect(toExample(page)).toBeVisible();
      await example(page).evaluate((element) => element.scrollIntoView());
      await expect(toSteps(page)).toBeVisible();
    },
  ],
] as const) {
  test(`${touch} stops the swap`, async ({ page }) => {
    await openHome(page);
    await act(page);
    await expectNoSwap(page);
  });
}

test("the dots swap to and fro with reduced motion, and nothing moves by itself", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await expectNoSwap(page);
  await toSteps(page).click();
  await expect(steps(page)).toBeInViewport();
  await toExample(page).click();
  await expect(example(page)).toBeInViewport();
});

test("the wait counts only while the block is in view, in the open tab", async ({
  page,
}) => {
  // Short enough that the block starts below the fold.
  await page.setViewportSize({ width: 375, height: 400 });
  await openHome(page);
  await observersReported(page);
  await page.clock.runFor(PAST_THE_WAIT_MS);

  await setTabShown(page, false);
  await toSteps(page).evaluate((button) =>
    button.scrollIntoView({ block: "end" }),
  );
  await expectNoSwap(page);

  await setTabShown(page, true);
  await expectSwap(page);
});

for (const width of [320, 375]) {
  test(`at ${width}px the page itself does not scroll sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 812 });
    await openHome(page);
    const extra = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(extra).toBe(0);
  });
}
