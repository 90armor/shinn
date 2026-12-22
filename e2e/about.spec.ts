import { expect, test } from "@playwright/test";
import { openDialog } from "./helpers";

test.use({ viewport: { width: 375, height: 812 } });

// One path: the other links to the page are unit-tested.
test("phone: About opens from the Menu, which closes", async ({ page }) => {
  await page.goto("/");
  const menu = await openDialog(
    page,
    page.getByRole("button", { name: "Menu", exact: true }),
    "Menu",
  );
  await menu.getByRole("link", { name: "About and privacy" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "About Shinn" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("About · Shinn");
  await expect(menu).toBeHidden();
});
