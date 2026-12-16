import { expect, test } from "@playwright/test";
import { waitForHydration } from "./helpers";

test("create a group with members typed as chips", async ({ page }) => {
  await page.goto("/groups/new");
  await expect(
    page.getByRole("heading", { level: 1, name: "New group" }),
  ).toBeVisible();
  const box = page.getByLabel("Who's in it?", { exact: true });
  // Enter before hydration would send the form instead of adding a chip.
  await waitForHydration(box);

  await page.getByLabel("Group name").fill("Office lunch");
  await page.getByRole("radio", { name: "KHR" }).check();

  // Enter adds a chip and does not send the form.
  for (const name of ["Aung", "Su", "Hla"]) {
    await box.fill(name);
    await box.press("Enter");
  }
  await expect(page).toHaveURL(/\/groups\/new$/);
  const added = page.getByRole("list", { name: "Added names" });
  await expect(added.getByRole("listitem")).toHaveText(["Aung", "Su", "Hla"]);
  await expect(box).toHaveValue("");

  // The same name again (other case, spaces) is refused with a note.
  await box.fill("  aung ");
  await box.press("Enter");
  await expect(page.getByText("“aung” is already added")).toBeVisible();
  await expect(added.getByRole("listitem")).toHaveCount(3);

  // × removes a chip; Backspace in the empty box removes the last one.
  await page.getByRole("button", { name: "Remove Su" }).click();
  await expect(box).toBeFocused();
  await box.fill("");
  await box.press("Backspace");
  await expect(added.getByRole("listitem")).toHaveText(["Aung"]);

  // A name still in the box when the form is sent is added too.
  await box.fill("Min Min");
  await page.getByRole("button", { name: "Create group" }).click();

  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Office lunch" }),
  ).toBeVisible();
  const members = page.getByRole("region", { name: "Members" });
  await expect(members.getByRole("listitem")).toHaveCount(2);
  await expect(members.getByText("Aung", { exact: true })).toBeVisible();
  await expect(members.getByText("Min Min", { exact: true })).toBeVisible();
  const activity = page.getByRole("region", { name: "Activity" });
  await expect(activity.getByText(/Added member/)).toHaveText([
    "Added member Min Min",
    "Added member Aung",
  ]);
});

test("a failed create keeps the chips and the typed name", async ({ page }) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await box.fill("Aung");
  await box.press("Enter");
  await box.fill("Su");

  // No group name: the server refuses.
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText("Error: Name is required")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Added names" }).getByRole("listitem"),
  ).toHaveText(["Aung"]);
  await expect(box).toHaveValue("Su");
});

test("Cancel goes home", async ({ page }) => {
  await page.goto("/groups/new");
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/$/);
});
