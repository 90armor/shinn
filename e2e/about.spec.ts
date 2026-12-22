import { expect, test, type Page } from "@playwright/test";
import { openDialog } from "./helpers";

// The About page (who sees a group, what is stored, deleting, contact) is
// one tap from Home, the sidebar and the phone's Menu.
async function expectAbout(page: Page) {
  await expect(page).toHaveURL(/\/about$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "About Shinn" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("About · Shinn");
}

test("desktop: About opens from the sidebar and from Home", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Groups" });
  await nav.getByRole("link", { name: "About and privacy" }).click();
  await expectAbout(page);

  await page.goto("/");
  const main = page.getByRole("main");
  await main.getByRole("link", { name: "About and privacy" }).click();
  await expectAbout(page);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("About opens from the Menu, which closes, and from Home", async ({
    page,
  }) => {
    await page.goto("/");
    const menu = await openDialog(
      page,
      page.getByRole("button", { name: "Menu", exact: true }),
      "Menu",
    );
    await menu.getByRole("link", { name: "About and privacy" }).click();
    await expectAbout(page);
    await expect(menu).toBeHidden();

    await page.goto("/");
    const main = page.getByRole("main");
    await main.getByRole("link", { name: "About and privacy" }).click();
    await expectAbout(page);
  });
});
