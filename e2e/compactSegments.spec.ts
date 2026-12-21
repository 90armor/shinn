import { expect, test, type Locator, type Page } from "@playwright/test";
import { waitForHydration } from "./helpers";

// The sidebar's Theme and Create group's Currency are small segmented bars
// (docs/decisions/ui.md › Compact Theme and Currency): only as wide as their
// segments, 44px tall, each segment's hit area the bar's full height.

// The bar is an unnamed div and a segment is the radio's <label>: neither has
// a role or name of its own, so they are found by the bar's grid class and the
// radio's parent. Geometry needs a real browser, so these checks live here.
async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error("not visible");
  return b;
}

/** Each radio's label: what a tap lands on (segment plus its before: layer). */
async function expectHitAreas44(page: Page, group: Locator) {
  const bar = await box(group.locator("div.grid"));
  expect(Math.round(bar.height)).toBe(44);
  for (const radio of await group.getByRole("radio").all()) {
    // A tap at the bar's top and bottom edge (inside its 4px padding) still
    // picks this segment.
    const seg = await box(radio.locator(".."));
    for (const y of [bar.y + 1, bar.y + bar.height - 1]) {
      const name = await page.evaluate(
        ([x, y]) =>
          document
            .elementFromPoint(x, y)
            ?.closest("label")
            ?.querySelector("input")?.value,
        [seg.x + seg.width / 2, y],
      );
      expect(name).toBe(await radio.getAttribute("value"));
    }
    expect(seg.width).toBeGreaterThanOrEqual(44);
  }
}

for (const width of [375, 1280]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 812 } });

    test("Currency is a small bar at the right end of its row", async ({
      page,
    }) => {
      await page.goto("/groups/new");
      const name = page.getByLabel("Group name");
      await expect(name).toHaveAttribute("placeholder", "Enter a group name");
      const currency = page.getByRole("radiogroup", { name: "Currency" });
      await waitForHydration(currency.getByRole("radio").first());
      const bar = await box(currency.locator("div.grid"));
      const field = await box(name);
      // Right edges line up; the bar is far narrower than the field.
      expect(
        Math.abs(bar.x + bar.width - (field.x + field.width)),
      ).toBeLessThan(1);
      expect(bar.width).toBeLessThan(240);
      await expectHitAreas44(page, currency);
      await currency.getByRole("radio", { name: "KHR" }).click();
      await expect(currency.getByRole("radio", { name: "KHR" })).toBeChecked();
    });

    test("Theme sits on one line with its label", async ({ page }) => {
      await page.goto("/");
      let scope: Page | Locator = page;
      if (width < 768) {
        const menu = page.getByRole("button", { name: "Menu", exact: true });
        await waitForHydration(menu);
        await menu.click();
        scope = page.getByRole("dialog", { name: "Menu" });
      }
      const theme = scope.getByRole("radiogroup", { name: "Theme" });
      await expect(theme).toBeVisible();
      const label = await box(theme.getByText("Theme", { exact: true }));
      const bar = await box(theme.locator("div.grid"));
      // Same line: the label's middle is inside the bar's height.
      const mid = label.y + label.height / 2;
      expect(mid).toBeGreaterThan(bar.y);
      expect(mid).toBeLessThan(bar.y + bar.height);
      expect(bar.x).toBeGreaterThan(label.x + label.width);
      expect(bar.width).toBeLessThan(160);
      await expectHitAreas44(page, theme);
    });
  });
}
