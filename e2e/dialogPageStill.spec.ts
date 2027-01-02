import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  openDialog,
  openRemoveMember,
  openTab,
  steppedBack,
  waitForHydration,
} from "./helpers";

// Found on the user's iPhone (2026-12-30): a swipe in an open dialog moved the
// page behind it. Chromium does the same.
test.describe.configure({ mode: "parallel" });

const MEMBERS = "Aung Bo Chit Daw Ei Hla Ko Lin Min Nay Su Yoon".split(" ");

/** A group page longer than the screen, a little scrolled. */
async function openLongGroup(page: Page) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E still page");
  for (const member of MEMBERS) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  await openTab(page, "Members");
  await page.evaluate(() => window.scrollTo(0, 60));
}

const pageY = (page: Page) => page.evaluate(() => window.scrollY);

/** Until two frames in a row show the same: a scroll goes on for a while. */
async function still(page: Page) {
  await page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame);
    const seen = () =>
      [window.scrollY]
        .concat(
          [...document.querySelectorAll("dialog[open] *")].map(
            (el) => el.scrollTop,
          ),
        )
        .join();
    let same = 0;
    for (let last = ""; same < 10; last = seen()) {
      await frame();
      same = seen() === last ? same + 1 : 0;
    }
  });
}

/** One finger from a point, `by` px down (negative: up). */
async function swipe(page: Page, at: { x: number; y: number }, by: number) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y === undefined ? [] : [{ x: at.x, y }],
    });
  await touch("touchStart", at.y);
  for (let step = 1; step <= 10; step++) {
    await touch("touchMove", at.y + (by * step) / 10);
  }
  await touch("touchEnd");
  await cdp.detach();
  await still(page);
}

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const addExpense = (page: Page) =>
  openDialog(
    page,
    page.getByRole("button", { name: "Add expense", exact: true }).first(),
    "Add expense",
  );

// The body has no role, label or text of its own.
const bodyOf = (dialog: Locator) => dialog.locator("[data-modal-body]");

test.describe("phone", () => {
  test.use({
    viewport: { width: 440, height: 800 },
    hasTouch: true,
    isMobile: true,
  });

  test("a swipe on the backdrop, the title or the buttons leaves the page still", async ({
    page,
  }) => {
    await openLongGroup(page);
    const dialog = await addExpense(page);
    const before = await pageY(page);
    const title = await centre(dialog.getByRole("heading").first());
    const save = await centre(
      dialog.getByRole("button", { name: "Add expense" }),
    );
    for (const at of [{ x: 220, y: 20 }, title, save]) {
      await swipe(page, at, -150);
      expect(await pageY(page)).toBe(before);
    }
    // The sheet reaches near the top; a finger down on the backdrop.
    await swipe(page, { x: 220, y: 20 }, 200);
    expect(await pageY(page)).toBe(before);

    // Closed, the page scrolls again.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await swipe(page, { x: 220, y: 500 }, -150);
    expect(await pageY(page)).toBeGreaterThan(before + 50);
  });

  test("a swipe on a body with nothing to scroll leaves the page still", async ({
    page,
  }) => {
    await openLongGroup(page);
    const dialog = await openDialog(
      page,
      page.getByRole("button", { name: "Group menu" }),
      "E2E still page",
    );
    const body = bodyOf(dialog);
    expect(await body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(
      0,
    );
    const before = await pageY(page);
    for (const by of [-150, 150]) {
      await swipe(page, await centre(body), by);
      expect(await pageY(page)).toBe(before);
    }
  });

  test("a long form scrolls by touch, and at its end the page stays still", async ({
    page,
  }) => {
    await openLongGroup(page);
    const dialog = await addExpense(page);
    await dialog.getByRole("radio", { name: "Exact amounts" }).check();
    const body = bodyOf(dialog);
    const before = await pageY(page);
    const box = (await body.boundingBox())!;
    const at = { x: box.x + 5, y: box.y + box.height - 40 };
    const top = () => body.evaluate((el) => el.scrollTop);
    const start = await top();
    await swipe(page, at, -200);
    expect(await top()).toBeGreaterThan(start + 100);
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const end = await top();
    await swipe(page, at, -200);
    expect(await top()).toBe(end);
    expect(await pageY(page)).toBe(before);
    await swipe(page, { ...at, y: box.y + 60 }, 200);
    expect(await top()).toBeLessThan(end - 100);
    expect(await pageY(page)).toBe(before);
  });

  test("the Menu leaves the page still too", async ({ page }) => {
    await openLongGroup(page);
    await page.setViewportSize({ width: 440, height: 300 });
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Menu" });
    await waitForHydration(menu);
    await menu.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    const before = await pageY(page);
    for (const x of [420, 100]) {
      await swipe(page, { x, y: 200 }, -150);
      await swipe(page, { x, y: 200 }, -150);
      expect(await pageY(page)).toBe(before);
    }
    // Closed, there is a page to scroll.
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await swipe(page, { x: 220, y: 200 }, -150);
    expect(await pageY(page)).toBeGreaterThan(before + 50);
  });

  test("a zoom and a finger along the typed text are left alone", async ({
    page,
  }) => {
    await openLongGroup(page);
    const dialog = await addExpense(page);
    const amount = dialog.getByLabel(/^Amount/);
    const stopped = (
      fingers: number,
      by: { x: number; y: number },
      ctrlKey = false,
    ) =>
      amount.evaluate(
        (target, { fingers, by, ctrlKey }) => {
          const send = (type: string, x: number, y: number) => {
            const touches = Array.from(
              { length: fingers },
              (_, identifier) =>
                new Touch({ identifier, target, clientX: x, clientY: y }),
            );
            const event =
              fingers > 0
                ? new TouchEvent(type, {
                    touches,
                    bubbles: true,
                    cancelable: true,
                  })
                : new WheelEvent("wheel", {
                    deltaX: x,
                    deltaY: y,
                    ctrlKey,
                    bubbles: true,
                    cancelable: true,
                  });
            target.dispatchEvent(event);
            return event.defaultPrevented;
          };
          if (fingers > 0) send("touchstart", 0, 0);
          return send("touchmove", by.x, by.y);
        },
        { fingers, by, ctrlKey },
      );
    // A finger down: the form is at its top, so nothing can scroll that way.
    expect(await stopped(1, { x: 0, y: 50 })).toBe(true);
    expect(await stopped(2, { x: 0, y: 50 })).toBe(false);
    expect(await stopped(0, { x: 0, y: -50 })).toBe(true);
    expect(await stopped(0, { x: 0, y: -50 }, true)).toBe(false);
    expect(await stopped(1, { x: 50, y: 0 })).toBe(true);
    await amount.focus();
    expect(await stopped(1, { x: 50, y: 0 })).toBe(false);
    expect(await stopped(1, { x: 0, y: 50 })).toBe(true);
  });

  test("zoomed in, or sideways with the keyboard up, a swipe still moves the view", async ({
    page,
  }) => {
    await openLongGroup(page);
    const dialog = await addExpense(page);
    // The page's size and zoom as Safari tells them; Chromium has no keyboard.
    const stopped = (view: { scale: number; covered: number }) =>
      dialog.evaluate((target, { scale, covered }) => {
        Object.defineProperty(window, "visualViewport", {
          configurable: true,
          value: {
            scale,
            height: document.documentElement.clientHeight - covered,
          },
        });
        const send = (type: string, clientY: number) => {
          const event = new TouchEvent(type, {
            touches: [new Touch({ identifier: 0, target, clientY })],
            bubbles: true,
            cancelable: true,
          });
          target.dispatchEvent(event);
          return event.defaultPrevented;
        };
        send("touchstart", 0);
        return send("touchmove", 50);
      }, view);
    expect(await stopped({ scale: 1, covered: 0 })).toBe(true);
    expect(await stopped({ scale: 2, covered: 0 })).toBe(false);
    // Upright, useKeyboardRoom makes room instead.
    expect(await stopped({ scale: 1, covered: 200 })).toBe(true);
    await page.setViewportSize({ width: 800, height: 440 });
    expect(await stopped({ scale: 1, covered: 200 })).toBe(false);
    expect(await stopped({ scale: 1, covered: 60 })).toBe(true);
  });

  test("Safari's bars get the dimmed colour from strips that take no tap", async ({
    page,
  }) => {
    await openLongGroup(page);
    // No role or text: they are only for Safari to read.
    const strips = page.locator(".dim-edge");
    await expect(strips).toHaveCount(0);
    const dialog = await addExpense(page);
    await expect(strips).toHaveCount(2);
    const seen = await strips.evaluateAll((all) =>
      all.map((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          top: box.top,
          bottom: window.innerHeight - box.bottom,
          deep: box.height > 10,
          wide: box.width === window.innerWidth,
          // Outside the open dialog it would be inert.
          open: el.matches("dialog:modal > :popover-open"),
          // Safari would read the popover's own clear backdrop instead.
          backdrop: getComputedStyle(el, "::backdrop").display,
          drawn: style.backgroundClip !== "text",
          clear: /^rgba|transparent/.test(style.backgroundColor),
        };
      }),
    );
    const strip = {
      deep: true,
      wide: true,
      open: true,
      backdrop: "none",
    };
    expect(seen).toEqual([
      expect.objectContaining({ ...strip, top: 0, drawn: false, clear: false }),
      expect.objectContaining({
        ...strip,
        bottom: 0,
        drawn: false,
        clear: false,
      }),
    ]);
    expect(
      await page.evaluate(
        () => document.elementFromPoint(220, 4)?.className ?? "",
      ),
    ).not.toContain("dim-edge");
    // Once it closes, iOS is given the page's own colour (RefreshStatusBar.tsx).
    const given = () =>
      page.evaluate(() => {
        const was = document.body.dataset.given;
        delete document.body.dataset.given;
        return was;
      });
    await page.evaluate(() => {
      new MutationObserver((changes) => {
        for (const node of changes.flatMap((c) => [...c.addedNodes])) {
          if (!(node instanceof HTMLElement)) continue;
          if (!node.matches("body > [data-status-bar]")) continue;
          document.body.dataset.given = String(
            getComputedStyle(node).backgroundColor ===
              getComputedStyle(document.body).backgroundColor,
          );
        }
      }).observe(document.body, { childList: true });
    });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(strips).toHaveCount(0);
    await expect.poll(given).toBe("true");
    await expect(page.locator("[data-status-bar]")).toHaveCount(0);

    // Also when the dialog goes with its row, which sends no "close".
    await steppedBack(page);
    const card = await openRemoveMember(
      page,
      page.getByRole("tabpanel", { name: "Members" }),
      "Yoon",
    );
    await card.getByRole("button", { name: "Remove" }).click();
    await expect(card).toHaveCount(0);
    await expect.poll(given).toBe("true");
  });
});

test("desktop: the wheel moves a long dialog, never the page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 400 });
  await openLongGroup(page);
  const dialog = await addExpense(page);
  const before = await pageY(page);
  await page.mouse.move(20, 200);
  await page.mouse.wheel(0, 200);
  await still(page);
  expect(await pageY(page)).toBe(before);

  // Its body, as on a phone: the title stays (dialogHeader.spec.ts).
  const body = bodyOf(dialog);
  const box = (await body.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 150);
  await still(page);
  expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  for (let turn = 0; turn < 4; turn++) {
    await page.mouse.wheel(0, 1000);
    await still(page);
  }
  expect(await pageY(page)).toBe(before);
});
