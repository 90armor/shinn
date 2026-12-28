import { expect, test } from "@playwright/test";
import { waitForHydration } from "./helpers";

// What a chat app and a browser get around the pages: the preview tags of a
// group's link, and the security headers.

test("a group's link shows its name and the picture to Viber, never a member", async ({
  page,
  request,
}) => {
  await page.goto("/groups/new");
  const box = page.getByLabel("Who's in it?", { exact: true });
  await waitForHydration(box);
  await page.getByLabel("Group name").fill("E2E ပုဂံ preview");
  for (const member of ["Aungpreview", "Supreview"]) {
    await box.fill(member);
    await box.press("Enter");
  }
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);

  // Viber is not in Next's own list of programs that read only <head>.
  const response = await request.get(page.url(), {
    headers: { "user-agent": "Viber" },
  });
  const [head] = (await response.text()).split("</head>");
  const tag = (property: string) =>
    new RegExp(`<meta property="${property}" content="([^"]*)"`).exec(
      head,
    )?.[1];

  expect(tag("og:title")).toBe("E2E ပုဂံ preview · Shinn");
  expect(tag("og:description")).toBe(
    "Split group expenses and see who owes whom.",
  );
  expect(tag("og:image:width")).toBe("1200");
  expect(head).not.toMatch(/Aungpreview|Supreview/);

  // The address in the tag is the hosted one; the path is served here too.
  const picture = new URL(tag("og:image") ?? "");
  const image = await request.get(picture.pathname + picture.search);
  expect(image.headers()["content-type"]).toBe("image/png");
});

test("every page has the security headers", async ({ request }) => {
  for (const path of ["/", "/groups/new", "/about", "/no-such-page"]) {
    const headers = (await request.get(path)).headers();
    const policy = headers["content-security-policy"];
    expect(policy, path).toContain("frame-ancestors 'none'");
    expect(policy, path).not.toContain("unsafe-eval");
    expect(headers["referrer-policy"], path).toBe("same-origin");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
  }
});

// Referrer-Policy: no-referrer would send "Origin: null" here, which Next
// refuses for a Server Action.
test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("Create group still posts with the headers on", async ({ page }) => {
    await page.goto("/groups/new");
    await page.getByLabel("Group name").fill("E2E no script");
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  });
});
