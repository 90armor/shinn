import { expect, test } from "@playwright/test";
import { waitForHydration } from "./helpers";

// What a chat app and a browser get around the pages: the preview tags of a
// group's link, and the security headers. Not a user flow, but only a built
// server shows where Next puts the tags and that the config is used.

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

  // On Vercel the tag has the site's own address, here localhost's: only the
  // path is checked.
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
