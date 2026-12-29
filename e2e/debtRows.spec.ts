import { expect, test, type Page } from "@playwright/test";
import {
  addExpenseOpener,
  openDialog,
  waitForHydration,
  steppedBack,
} from "./helpers";

// Who pays whom rows (review PR B): initials "A → B", the amount as a
// right-aligned column, a shorter "Mark paid" button on
// phones, where the initials go under 360px. Names are never cut
// (UI polish PR 2, audit item 3): a long one wraps between the names.
test.describe.configure({ mode: "parallel" });

// 40 characters, the longest a member name can be.
const LONG = "Mya Thandar Aung Kyaw Zin Htet Naing Oo";
const NAMES = ["Aung", LONG, "Bo Bo", "Daw Mya"];

async function groupWithDebts(page: Page, total: string) {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("Debt rows");
  await page.getByRole("radio", { name: "MMK" }).check();
  for (const member of NAMES) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);

  // Paid by Aung, shared by all four: three lines of a quarter each.
  const dialog = await openDialog(page, addExpenseOpener(page), "Add expense");
  await dialog.getByLabel("Amount (MMK)").fill(total);
  await dialog
    .getByRole("radiogroup", { name: "Paid by" })
    .getByRole("radio", { name: "Aung", exact: true })
    .check();
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await steppedBack(page);
  const lines = page
    .getByRole("region", { name: "Who pays whom" })
    .getByRole("list", { name: "Who pays whom" })
    .getByRole("listitem");
  await expect(lines).toHaveCount(3);
  return lines;
}

// The largest total (9,999,999,999), and a usual one (120,000: 30,000 each).
const CASES = [
  { width: 320, total: "9999999999" },
  { width: 320, total: "120000" },
  { width: 375, total: "9999999999" },
  { width: 360, total: "120000" },
  { width: 375, total: "120000" },
  { width: 390, total: "120000" },
  { width: 1280, total: "9999999999" },
];

for (const { width, total } of CASES) {
  test(`at ${width}px, total ${total}: names never cut, the amount in a column, the button beside them`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const lines = await groupWithDebts(page, total);
    const phone = width < 640;
    const huge = total.length === 10;

    const edges = [];
    for (const line of await lines.all()) {
      const label = (await line.textContent()) ?? "";
      // "A pays B": the first box in the names-and-amount column.
      const names = line.locator(":scope > span:nth-child(2) > span").first();
      const amount = line.getByText(/^[\d,]+ MMK$/);
      const button = line.getByRole("button", {
        // Starts with the words shown (voice control), then says the line.
        name: phone
          ? /^Mark paid .+ pays Aung /
          : /^Mark as paid .+ pays Aung /,
      });
      // The initials only repeat the names: they go under 360px, no wider.
      await expect(line.locator(":scope > span[aria-hidden]")).toBeVisible({
        visible: width >= 360,
      });
      const [n, a, b] = [
        (await names.boundingBox())!,
        (await amount.boundingBox())!,
        (await button.boundingBox())!,
      ];
      // Short names fit one line (two at 360 and 375px, beside "Mark paid": the
      // user's choice over "Paid", 2026-12-22), except beside the largest amount on a
      // phone (a narrower column; then they wrap between the names, as the
      // 40-character name may anywhere). The amount is one line from sm up
      // (on phones the largest amount may break, never overlap the button).
      if (!label.includes(LONG) && !(phone && huge))
        expect(n.height, label).toBeLessThan(
          width === 360 || width === 375 ? 50 : 30,
        );
      if (!phone || !huge) expect(a.height, label).toBeLessThan(30);
      // Never cut: no "…", nothing hidden.
      expect(
        await names.evaluate((el) => el.scrollWidth <= el.clientWidth),
        label,
      ).toBe(true);
      // On phones the amount sits under the names, from sm up beside them.
      if (phone) expect(a.y, label).toBeGreaterThanOrEqual(n.y + n.height - 1);
      // (centred on the row, also when long names take more lines).
      else
        expect(
          Math.abs(a.y + a.height / 2 - (n.y + n.height / 2)),
          label,
        ).toBeLessThan(4);
      expect(
        await amount.evaluate((el) => el.scrollWidth <= el.clientWidth),
        label,
      ).toBe(true);
      // The button is beside them, never wrapped onto a line of its own.
      expect(b.x, label).toBeGreaterThanOrEqual(
        Math.max(n.x + n.width, a.x + a.width),
      );
      await expect(
        button.getByText(phone ? "Mark paid" : "Mark as paid", { exact: true }),
      ).toBeVisible();
      edges.push(Math.round(phone ? a.x : a.x + a.width));
    }
    // A column: same left edge on phones, same right edge from sm up.
    expect(new Set(edges).size).toBe(1);

    // The long name is shown whole (it may wrap inside, being longer than
    // the column); the short name after "pays" stays on one line.
    const long = lines
      .filter({ hasText: LONG })
      .locator(":scope > span:nth-child(2) > span")
      .first();
    await expect(long).toHaveText(`${LONG} pays Aung`);
    const aung = long.locator(":scope > span").last();
    await expect(aung).toHaveText("Aung");
    expect((await aung.boundingBox())!.height).toBeLessThan(30);
    // Nothing spills past the page.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
}
