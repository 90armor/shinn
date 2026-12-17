import { expect, test, type Page } from "@playwright/test";
import { waitForHydration } from "./helpers";

// Theme choice (docs/decisions/ui.md › Theme choice): System follows the OS by
// CSS alone, a stored Light/Dark is applied by the inline <head> script before
// React loads, and the page still works when storage is blocked. No group is
// needed: nothing here touches group data. Each test gets a fresh context, so
// localStorage starts empty.
test.use({ colorScheme: "dark" });

const THEME_KEY = "shinn.theme";
// Computed body background = the paper token (docs/DESIGN_SYSTEM.md).
const LIGHT_PAPER = "rgb(250, 248, 244)";
const DARK_PAPER = "rgb(23, 25, 26)"; // #17191a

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
