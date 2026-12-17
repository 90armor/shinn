import { expect, test, type Page } from "@playwright/test";
import { addExpenseOpener, openDialog, waitForHydration } from "./helpers";

// Who pays whom rows (review PR B): one line each, initials "A → B", the
// amount as a right-aligned column, a short "Paid" button on phones.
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
  { width: 375, total: "9999999999" },
  { width: 375, total: "120000" },
  { width: 1280, total: "9999999999" },
];

for (const { width, total } of CASES) {
  test(`at ${width}px, total ${total}: names on one line, the amount in a column, the button beside them`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const lines = await groupWithDebts(page, total);
    const phone = width < 640;
    const huge = total.length === 10;

    const edges = [];
    for (const line of await lines.all()) {
      const label = (await line.textContent()) ?? "";
      const names = line.getByTitle(/ pays /);
      const amount = line.getByText(/^[\d,]+ MMK$/);
      const button = line.getByRole("button", { name: /^Mark as paid: / });
      const [n, a, b] = [
        (await names.boundingBox())!,
        (await amount.boundingBox())!,
        (await button.boundingBox())!,
      ];
      // Names are one line (no wrapping); so is the amount from sm up (on
      // phones the largest amount may break, never overlap the button).
      expect(n.height, label).toBeLessThan(30);
      if (!phone || !huge) expect(a.height, label).toBeLessThan(30);
      // On phones the amount sits under the names, from sm up beside them.
      if (phone) expect(a.y, label).toBeGreaterThanOrEqual(n.y + n.height - 1);
      else expect(Math.abs(a.y - n.y), label).toBeLessThan(4);
      expect(
        await amount.evaluate((el) => el.scrollWidth <= el.clientWidth),
        label,
      ).toBe(true);
      // The button is beside them, never wrapped onto a line of its own.
      expect(b.x, label).toBeGreaterThanOrEqual(
        Math.max(n.x + n.width, a.x + a.width),
      );
      // innerText: only the visible label ("Paid" or "Mark as paid").
      expect(await button.innerText()).toBe(phone ? "Paid" : "Mark as paid");
      edges.push(Math.round(phone ? a.x : a.x + a.width));
    }
    // A column: same left edge on phones, same right edge from sm up.
    expect(new Set(edges).size).toBe(1);

    // The long name ends in "…" rather than wrapping; the full line is its title.
    const long = lines.filter({ hasText: LONG });
    const names = long.getByTitle(`${LONG} pays Aung`);
    await expect(names).toBeVisible();
    expect(await names.evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(
      true,
    );
    // Nothing spills past the page.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
}
