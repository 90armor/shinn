import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShareGroup, copyText, useGroupLink } from "./ShareGroup";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";

// Server render: the origin is only known in the browser, so the input holds
// the path here and `origin + path` after hydration (checked in E2E, which
// also checks what Copy link puts on the clipboard).
function render(justCreated = false): string {
  return renderToStaticMarkup(
    createElement(ShareGroup, { groupId: GROUP_ID, justCreated }),
  );
}

describe("ShareGroup", () => {
  it("shows the group link in a labelled read-only input, without any query", () => {
    const html = render(true);
    const input = html.match(/<input[^>]*>/)?.[0] ?? "";
    expect(input).toContain(`value="/groups/${GROUP_ID}"`);
    expect(input).toContain(`readOnly=""`);
    const id = input.match(/id="([^"]+)"/)?.[1];
    expect(html).toContain(`<label for="${id}"`);
    expect(html).toMatch(/>Group link<\/label>/);
  });

  it("has a Copy link button and an empty polite status for the result", () => {
    const html = render();
    expect(html).toMatch(/<button type="button"[^>]*>Copy link<\/button>/);
    expect(html).toMatch(/<p role="status" aria-live="polite"[^>]*><\/p>/);
  });

  it("says anyone with the link can edit, and to save it", () => {
    expect(render()).toContain(
      "Anyone with this link can view and edit this group. There is no login, so save the link.",
    );
  });

  it("shows the created notice only right after creating", () => {
    const notice = "Group created — save this link to come back.";
    expect(render(true)).toContain(notice);
    expect(render(false)).not.toContain(notice);
  });
});

// The Copy link result: true -> "Link copied"; false -> the input is selected
// and the status says "Select the link and copy it".
describe("copyText", () => {
  it("writes the text and reports success", async () => {
    const written: string[] = [];
    const clipboard = {
      writeText: async (text: string) => void written.push(text),
    };
    await expect(copyText(clipboard, "https://x.test/groups/1")).resolves.toBe(
      true,
    );
    expect(written).toEqual(["https://x.test/groups/1"]);
  });

  it("reports failure when the browser refuses (no permission)", async () => {
    const clipboard = {
      writeText: () =>
        Promise.reject(new DOMException("denied", "NotAllowedError")),
    };
    await expect(copyText(clipboard, "x")).resolves.toBe(false);
  });

  it("reports failure without a clipboard (plain http on a LAN address)", async () => {
    await expect(copyText(undefined, "x")).resolves.toBe(false);
  });
});

describe("useGroupLink", () => {
  // The server has no origin: the path only. The browser's origin + path is
  // checked in E2E (Copy link and Copy text).
  it("is the group path on the server, with no query", () => {
    function Link() {
      return createElement("span", null, useGroupLink(GROUP_ID));
    }
    expect(renderToStaticMarkup(createElement(Link))).toBe(
      `<span>/groups/${GROUP_ID}</span>`,
    );
  });
});
