import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sharePhone, usePhoneShare } from "./phoneShare";

const DATA = { url: "https://x.test/groups/1" };

/** A navigator whose share() rejects with `error`. */
function rejecting(error: unknown) {
  return { share: () => Promise.reject(error) };
}

describe("sharePhone", () => {
  it("passes the data on unchanged, as a method call on the navigator", async () => {
    // A detached call throws "Illegal invocation" in a real browser, so the
    // fake records what it was called on.
    const calls: { on: unknown; data: ShareData }[] = [];
    const nav = {
      share(this: unknown, data: ShareData) {
        calls.push({ on: this, data });
        return Promise.resolve();
      },
    };
    await expect(sharePhone(nav, DATA)).resolves.toBe("done");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.on).toBe(nav);
    expect(calls[0]?.data).toEqual(DATA);
  });

  it.each(["AbortError", "InvalidStateError"])(
    "is done on %s: closed by the user, or a menu is already open",
    async (name) => {
      const nav = rejecting(new DOMException("x", name));
      await expect(sharePhone(nav, DATA)).resolves.toBe("done");
    },
  );

  it.each([
    new DOMException("x", "NotAllowedError"),
    new DOMException("x", "DataError"),
    new TypeError("x"),
    "not an error",
  ])("fails on any other error (%s), so the caller copies", async (error) => {
    await expect(sharePhone(rejecting(error), DATA)).resolves.toBe("failed");
  });

  it("fails when the browser has no share()", async () => {
    await expect(sharePhone({}, DATA)).resolves.toBe("failed");
  });
});

describe("usePhoneShare", () => {
  // The browser's side (navigator.share, the width) is in
  // e2e/phoneShare.spec.ts.
  it("is false on the server: no button that needs JavaScript", () => {
    function Probe() {
      return createElement("span", null, String(usePhoneShare()));
    }
    expect(renderToStaticMarkup(createElement(Probe))).toBe(
      "<span>false</span>",
    );
  });
});
