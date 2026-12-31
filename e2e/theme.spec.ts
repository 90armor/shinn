import { expect, test, type Page } from "@playwright/test";
import { steppedBack, waitForHydration } from "./helpers";

// Theme choice (docs/decisions/ui.md › Theme choice): System follows the OS by
// CSS alone, a stored Light/Dark is applied by the inline <head> script before
// React loads, and the page still works when storage is blocked. No group is
// needed: nothing here touches group data. Each test gets a fresh context, so
// localStorage starts empty.
test.use({ colorScheme: "dark" });

const THEME_KEY = "shinn.theme";
// Computed body background = the paper token (docs/DESIGN_SYSTEM.md).
const LIGHT_PAPER = "rgb(250, 250, 250)";
const DARK_PAPER = "rgb(10, 10, 10)"; // #0a0a0a

// The sidebar's copy at desktop width (the Menu drawer's copy is closed).
function themeButton(page: Page, name: string) {
  return page
    .getByRole("radiogroup", { name: "Theme" })
    .getByRole("radio", { name });
}

async function expectBody(page: Page, color: string) {
  await expect(page.locator("body")).toHaveCSS("background-color", color);
}

function storedTheme(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), THEME_KEY);
}

/** Collects console errors and uncaught page errors from now on. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** Reloads with every Next.js JS chunk aborted: React never hydrates, so only the inline script can set the theme. */
async function reloadWithoutReact(page: Page) {
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.reload();
}

test("OS dark and nothing stored: System, dark page", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await expectBody(page, DARK_PAPER);

  const system = themeButton(page, "System");
  await waitForHydration(system);
  await expect(system).toBeChecked();
  await expect(themeButton(page, "Light")).not.toBeChecked();
  expect(errors).toEqual([]);
});

test("Light is remembered and applied before React loads (OS dark)", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  const light = themeButton(page, "Light");
  await waitForHydration(light);
  await light.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expectBody(page, LIGHT_PAPER);
  expect(await storedTheme(page)).toBe("light");
  // Checked before the reload: the aborted chunks log "Failed to load resource".
  expect(errors).toEqual([]);

  await reloadWithoutReact(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expectBody(page, LIGHT_PAPER);
});

test("a choice made in another tab applies here", async ({ context }) => {
  // Two tabs of one context share localStorage; the other tab hears the
  // change through the `storage` event.
  const here = await context.newPage();
  const other = await context.newPage();
  await here.goto("/");
  await other.goto("/groups/new");
  await waitForHydration(themeButton(here, "Light"));
  const otherDark = themeButton(other, "Dark");
  await waitForHydration(otherDark);

  await otherDark.click();
  await expect(here.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(themeButton(here, "Dark")).toBeChecked();

  await themeButton(other, "System").click();
  await expect(here.locator("html")).not.toHaveAttribute("data-theme");
  await expect(themeButton(here, "System")).toBeChecked();
});

test("System forgets the choice and follows the OS live", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/groups/new");
  const dark = themeButton(page, "Dark");
  await waitForHydration(dark);
  await dark.click();
  await expect(dark).toBeChecked();
  expect(await storedTheme(page)).toBe("dark");

  const system = themeButton(page, "System");
  await system.click();
  await expect(system).toBeChecked();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  expect(await storedTheme(page)).toBeNull();
  await expectBody(page, DARK_PAPER);

  // The OS switches to light while the page is open: no reload needed.
  await page.emulateMedia({ colorScheme: "light" });
  await expectBody(page, LIGHT_PAPER);
  expect(errors).toEqual([]);
});

// iOS reads the status bar's colour only when an element fixed to the top comes
// or goes, so a theme change adds one for a moment (RefreshStatusBar.tsx). What
// iOS then does can only be seen on an iPhone.
test.describe("the status bar is given the new colour", () => {
  /** Records each strip as it is added: its colour, and what it lies over. */
  async function watchStrips(page: Page) {
    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { seenStrips: seen });
      new MutationObserver((changes) => {
        for (const node of changes.flatMap((c) => [...c.addedNodes])) {
          if (!(node instanceof HTMLElement)) continue;
          if (!node.matches("[data-status-bar]")) continue;
          const style = getComputedStyle(node);
          const box = node.getBoundingClientRect();
          const whole = box.top === 0 && box.width === innerWidth;
          seen.push(
            [
              style.position,
              style.backgroundColor,
              whole && box.height >= 16 ? "whole edge" : "partly",
              node.matches("dialog[open] > :popover-open")
                ? "in a dialog"
                : "on the page",
              ...(getComputedStyle(node, "::backdrop").display === "none"
                ? []
                : ["with a backdrop"]),
            ].join(" "),
          );
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
  }
  const strips = (page: Page) =>
    page.evaluate(
      () => (window as unknown as { seenStrips: string[] }).seenStrips,
    );
  const left = (page: Page) => page.locator("[data-status-bar]");

  test("when the OS changes, also while the app is in the background", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForHydration(themeButton(page, "System"));
    await watchStrips(page);
    const light = `fixed ${LIGHT_PAPER} whole edge on the page`;
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => strips(page)).toEqual([light]);
    await expect(left(page)).toHaveCount(0);

    const setVisibility = (state: "hidden" | "visible") =>
      page.evaluate((value) => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => value,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
    // Nothing changed meanwhile: no strip.
    await setVisibility("hidden");
    await setVisibility("visible");
    await setVisibility("hidden");
    await page.emulateMedia({ colorScheme: "dark" });
    await expectBody(page, DARK_PAPER);
    expect(await strips(page)).toEqual([light]);
    await setVisibility("visible");
    await expect
      .poll(() => strips(page))
      .toEqual([light, `fixed ${DARK_PAPER} whole edge on the page`]);
    await expect(left(page)).toHaveCount(0);
  });

  test("when the Theme choice changes, also in the open Menu and once it closes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await waitForHydration(menu);
    await menu.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await watchStrips(page);
    await drawer.getByRole("radio", { name: "Light" }).click();
    const inMenu = `fixed ${LIGHT_PAPER} whole edge in a dialog`;
    await expect.poll(() => strips(page)).toEqual([inMenu]);
    await expect(left(page)).toHaveCount(0);
    await expect(drawer).toBeVisible();

    // On the user's iPhone the bar kept the old colour after that one
    // (2026-12-31): one more on the page itself, once the Menu is gone.
    await drawer.getByRole("button", { name: "Close menu" }).click();
    await expect(drawer).toBeHidden();
    const after = `fixed ${LIGHT_PAPER} whole edge on the page`;
    await expect.poll(() => strips(page)).toEqual([inMenu, after]);
    await expect(left(page)).toHaveCount(0);

    // The Menu dims the bar while it is open, so closing it gives the page's
    // colour back with no change of theme too, once.
    await steppedBack(page);
    await menu.click();
    const dimmed = drawer.locator(".dim-edge:popover-open");
    await expect(dimmed).toHaveCount(2);
    await drawer.getByRole("button", { name: "Close menu" }).click();
    await expect(drawer).toBeHidden();
    await expect(dimmed).toHaveCount(0);
    await steppedBack(page);
    expect(await strips(page)).toEqual([inMenu, after, after]);
  });
});

test("blocked storage: the page still loads and the choice still applies", async ({
  page,
}) => {
  // Site data blocked: reaching localStorage throws, as in some browsers'
  // privacy modes. Runs before any page script, the inline one included.
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/");
  expect(
    await page.evaluate(() => {
      try {
        void window.localStorage;
        return false;
      } catch {
        return true;
      }
    }),
  ).toBe(true);

  const system = themeButton(page, "System");
  await waitForHydration(system);
  await expect(system).toBeChecked();
  await expectBody(page, DARK_PAPER);

  await themeButton(page, "Light").click();
  await expectBody(page, LIGHT_PAPER);
  await themeButton(page, "Dark").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectBody(page, DARK_PAPER);
  expect(pageErrors).toEqual([]);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the Menu drawer has the Theme choice; picking one keeps it open", async ({
    page,
  }) => {
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await waitForHydration(menu);
    await menu.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();

    const dark = drawer
      .getByRole("radiogroup", { name: "Theme" })
      .getByRole("radio", { name: "Dark" });
    await dark.click();
    await expect(dark).toBeChecked();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await storedTheme(page)).toBe("dark");
    await expect(drawer).toBeVisible();
  });
});
